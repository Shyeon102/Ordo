"""Local SQLite reference tests; not workerd/D1 or production tests."""
import sqlite3, unittest
from pathlib import Path
DDL = Path(__file__).resolve().parents[1]/'reference-schema.sql'
class Schema(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:',isolation_level=None)
        self.db.executescript(DDL.read_text())
        for o in ['o','other']:
            self.add('organizations',id=o,name=o,created_at=0,updated_at=0)
        for u,o in [('admin','o'),('u','o'),('v','o'),('foreign','other')]:
            self.add('users',id=u,organization_id=o,username=u,display_name=u,status='ACTIVE',created_at=0,updated_at=0)
        for e,u,o in [('e','u','o'),('f','v','o'),('x','foreign','other')]:
            self.add('employee_profiles',id=e,organization_id=o,user_id=u,color='#123456',created_at=0,updated_at=0)
        for store,o in [('a','o'),('b','o'),('z','other')]:
            self.add('stores',id=store,organization_id=o,name=store,created_at=0,updated_at=0)
        for st in ['a','b']:
            self.add('store_networks',id='n'+st,organization_id='o',store_id=st,ip_range='192.0.2.1/32',created_by='admin',created_at=0,updated_at=0)
            self.add('employee_store_assignments',organization_id='o',employee_id='e',store_id=st,assigned_by='admin',assigned_at=0,updated_at=0)
    def tearDown(self): self.db.close()
    def add(self,t,**kw): self.db.execute(f"INSERT INTO {t} ({','.join(kw)}) VALUES ({','.join('?' for _ in kw)})",tuple(kw.values()))
    def reject(self,fn):
        with self.assertRaises(sqlite3.IntegrityError): fn()
    def count(self,t): return self.db.execute(f'SELECT count(*) FROM {t}').fetchone()[0]
    def session(self,id='w',store='a',status='OPEN',start=1000,end=None,**kw): self.add('work_sessions',id=id,organization_id='o',employee_id='e',store_id=store,status=status,started_at=start,ended_at=end,revision=0,created_at=0,updated_at=0,**kw)
    def event(self,id='i',store='a',kind='IN',network=None): self.add('attendance_events',id=id,organization_id='o',employee_id='e',store_id=store,event_type=kind,occurred_at=1000,network_id=network or 'n'+store,created_at=0)
    def shift(self,id,store='a',start=1000,end=2000,employee='e',kind='ASSIGNED'):
        self.add('shifts',id=id,organization_id='o',store_id=store,local_date='2026-12-01',created_by='admin',created_at=0,updated_at=0)
        self.add('shift_revisions',id='r'+id,organization_id='o',shift_id=id,employee_id=employee,kind=kind,start_at=start,end_at=end,created_by='admin',created_at=0)
    def closing(self):
        self.add('monthly_closings',id='m',organization_id='o',store_id='a',year=2026,month=12,created_at=0,updated_at=0)
        self.add('monthly_closing_revisions',id='mr',organization_id='o',monthly_closing_id='m',version=1,submitted_by='admin',submitted_at=0)
    def snapshot(self,e='e'): self.add('monthly_closing_snapshots',organization_id='o',closing_revision_id='mr',employee_id=e,employee_name=e,gross_seconds=3600,deduction_seconds=1800,net_seconds=1800,created_at=0)
    def submit(self):
        self.db.execute("UPDATE monthly_closing_revisions SET sealed_at=1 WHERE id='mr'")
        self.db.execute("UPDATE monthly_closings SET current_revision_id='mr',status='SUBMITTED' WHERE id='m'")
    def test_01_schema_and_foreign_keys(self):
        self.assertEqual(self.db.execute('PRAGMA foreign_key_check').fetchall(),[])
        self.reject(lambda:self.add('employee_store_assignments',organization_id='o',employee_id='e',store_id='z',assigned_by='admin',assigned_at=0,updated_at=0))
    def test_02_unique_assignment(self):
        self.reject(lambda:self.add('employee_store_assignments',organization_id='o',employee_id='e',store_id='a',assigned_by='admin',assigned_at=0,updated_at=0))
    def test_03_single_open_and_atomic_replacement(self):
        self.session(); self.reject(lambda:self.session('w2','b'))
        self.db.execute('BEGIN'); self.db.execute("UPDATE work_sessions SET status='INCOMPLETE' WHERE id='w'"); self.session('w2','b'); self.db.execute('COMMIT')
        self.assertEqual(self.db.execute("SELECT status,ended_at FROM work_sessions WHERE id='w'").fetchone(),('INCOMPLETE',None))
        self.assertEqual(self.db.execute("SELECT count(*) FROM work_sessions WHERE status='OPEN'").fetchone()[0],1)
    def test_04_event_scope_and_immutability(self):
        self.reject(lambda:self.event(network='nb')); self.event(); self.reject(lambda:self.session(store='b',clock_in_event_id='i')); self.session(clock_in_event_id='i')
        self.reject(lambda:self.db.execute("UPDATE attendance_events SET occurred_at=2 WHERE id='i'"))
        self.reject(lambda:self.db.execute("DELETE FROM attendance_events WHERE id='i'"))
    def test_05_failed_batch_rolls_back_when_transaction_aborted(self):
        self.session(); self.db.execute('BEGIN'); self.event(); self.reject(lambda:self.session('w2')); self.db.execute('ROLLBACK'); self.assertEqual(self.count('attendance_events'),0)
    def test_06_assertion_guard(self):
        self.db.execute('BEGIN'); self.event(); self.reject(lambda:self.db.execute("INSERT INTO transaction_assertions VALUES ('guard',COALESCE((SELECT version=99 FROM organization_write_versions WHERE organization_id='o'),0))")); self.db.execute('ROLLBACK'); self.assertEqual(self.count('attendance_events'),0)
        self.reject(lambda:self.db.execute("INSERT INTO transaction_assertions VALUES ('guard',COALESCE((SELECT version=0 FROM organization_write_versions WHERE organization_id='missing'),0))"))
    def test_07_contract_overlap_and_version(self):
        def c(id,start,end=None): self.add('contract_hours',id=id,organization_id='o',employee_id='e',weekly_minutes=1200,effective_from=start,effective_until=end,created_by='admin',created_at=0)
        c('c','2026-01-01'); self.reject(lambda:c('c2','2026-12-01')); self.reject(lambda:self.db.execute("UPDATE contract_hours SET weekly_minutes=1 WHERE id='c'")); self.db.execute("UPDATE contract_hours SET effective_until='2026-12-01' WHERE id='c'"); c('c2','2026-12-01')
    def test_08_availability_windows(self):
        self.add('recurring_availabilities',id='a1',organization_id='o',employee_id='e',day_of_week=1,availability_type='PARTIAL',effective_from='2026-01-01',updated_by='admin',created_at=0,updated_at=0)
        def w(id,a,b): self.add('recurring_availability_windows',id=id,organization_id='o',availability_id='a1',start_minute=a,end_minute=b)
        w('x',600,840); w('y',1080,1380); self.reject(lambda:w('z',800,900))
    def test_09_draft_and_published_overlap(self):
        self.shift('s1'); self.shift('s2','b',1500,2500)
        self.db.execute("UPDATE shifts SET published_revision_id='rs1' WHERE id='s1'")
        self.db.execute("UPDATE shifts SET draft_revision_id='rs2' WHERE id='s2'")
        self.reject(lambda:self.db.execute("UPDATE shifts SET published_revision_id='rs2' WHERE id='s2'"))
        self.assertEqual(self.db.execute("SELECT published_revision_id FROM shifts WHERE id='s2'").fetchone()[0],None)
    def test_10_publication_seal(self):
        self.shift('s1'); self.shift('s2','a',2000,3000)
        self.add('schedule_publications',id='p',organization_id='o',store_id='a',date_from='2026-12-01',date_to='2026-12-01',published_by='admin',published_at=0)
        def item(s): self.add('schedule_publication_items',organization_id='o',publication_id='p',shift_id=s,shift_revision_id='r'+s)
        item('s1'); self.db.execute("UPDATE schedule_publications SET sealed_at=1 WHERE id='p'"); self.reject(lambda:item('s2'))
    def test_11_closing_lock_snapshot_and_reopen(self):
        self.closing(); self.session(); self.add('work_session_periods',organization_id='o',work_session_id='w',monthly_closing_id='m'); self.snapshot(); self.submit()
        self.reject(lambda:self.db.execute("UPDATE work_sessions SET started_at=5 WHERE id='w'")); self.reject(lambda:self.snapshot('f')); self.reject(lambda:self.db.execute("DELETE FROM monthly_closing_snapshots"))
        self.db.execute("UPDATE monthly_closing_revisions SET approved_by='admin',approved_at=2 WHERE id='mr'"); self.db.execute("UPDATE monthly_closings SET status='APPROVED' WHERE id='m'")
        self.db.execute("UPDATE monthly_closing_revisions SET returned_by='admin',returned_at=3,return_reason='test' WHERE id='mr'"); self.db.execute("UPDATE monthly_closings SET status='OPEN',current_revision_id=NULL WHERE id='m'")
        self.db.execute("UPDATE work_sessions SET started_at=5 WHERE id='w'"); self.reject(lambda:self.snapshot('f'))
    def test_12_report_seal(self):
        self.closing(); self.snapshot(); self.submit()
        self.add('monthly_report_revisions',id='r',organization_id='o',year=2026,month=12,version=1,reference_policy_id='test',created_by='admin',created_at=0)
        def source(): self.add('monthly_report_sources',organization_id='o',report_revision_id='r',store_id='a',closing_revision_id='mr')
        self.reject(source); self.db.execute("UPDATE monthly_closing_revisions SET approved_by='admin',approved_at=2 WHERE id='mr'"); self.db.execute("UPDATE monthly_closings SET status='APPROVED' WHERE id='m'"); source()
        self.db.execute("UPDATE monthly_report_revisions SET sealed_at=3 WHERE id='r'")
        self.reject(lambda:self.add('monthly_report_snapshots',organization_id='o',report_revision_id='r',employee_id='e',employee_name='e',gross_seconds=1,deduction_seconds=0,net_seconds=1))
    def test_13_idempotency(self):
        def k(): self.add('idempotency_keys',organization_id='o',user_id='u',operation='clock_in',request_key='k',request_hash='h',response_json='{}',created_at=0,expires_at=100)
        k(); self.reject(k)
    def test_14_strict_types_and_invalid_duration(self):
        self.reject(lambda:self.session(status='COMPLETED',end=0)); self.reject(lambda:self.session(start='bad'))
if __name__=='__main__': unittest.main(verbosity=2)
