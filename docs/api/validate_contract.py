"""Offline structural checks; requires jsonschema. Not full OpenAPI or runtime validation."""
import json
import re
from pathlib import Path
from jsonschema import Draft202012Validator, FormatChecker, ValidationError

root = Path(__file__).resolve().parent
api = json.loads((root / 'openapi.json').read_text())
schemas = api['components']['schemas']
req_source = (root.parent / 'product/functional-requirements.md').read_text()
reqs = set(re.findall(r'\| ([A-Z]+-\d+) \|', req_source))
ids = set()
referenced = set()
covered = set()

def walk(value):
    if isinstance(value, dict):
        if '$ref' in value:
            ref = value['$ref']
            assert ref.startswith('#/components/schemas/'), ref
            assert ref.split('/')[-1] in schemas, ref
            referenced.add(ref.split('/')[-1])
        for child in value.values():
            walk(child)
    elif isinstance(value, list):
        for child in value:
            walk(child)

walk(api)
for name, schema in schemas.items():
    Draft202012Validator.check_schema(schema)
for path, methods in api['paths'].items():
    placeholders = set(re.findall(r'\{(\w+)\}', path))
    for method, op in methods.items():
        oid = op['operationId']
        assert oid not in ids, oid
        ids.add(oid)
        assert op['x-authorization'].strip(), oid
        assert op['x-requirements'], oid
        if path == '/health':
            assert method == 'get' and oid == 'health' and op['security'] == []
            assert set(op['x-requirements']) == {'OBS-01', 'MNT-01'}
            assert set(op['responses']) == {'200'}
        else:
            assert set(op['x-requirements']) <= reqs, (oid, set(op['x-requirements']) - reqs)
            covered.update(op['x-requirements'])
            assert '401' in op['responses'] and '403' in op['responses'], oid
        parameters = op.get('parameters', [])
        keys = [(p['in'], p['name']) for p in parameters]
        assert len(keys) == len(set(keys)), oid
        assert placeholders == {p['name'] for p in parameters if p['in']=='path' and p['required']}, oid
        for header in ('If-Match', 'Idempotency-Key'):
            if ('header', header) in keys:
                assert parameters[keys.index(('header', header))].get('required') is True, oid
                assert {'400', '409'} <= op['responses'].keys(), oid
        if ('header','If-Match') in keys:
            assert {'412','428'} <= op['responses'].keys(), oid
        assert any(k.startswith('2') for k in op['responses']), oid
        for param in parameters:
            Draft202012Validator.check_schema(param['schema'])
        if 'requestBody' in op:
            for c in op['requestBody']['content'].values():
                Draft202012Validator.check_schema(c['schema'])
        for response in op['responses'].values():
            for c in response.get('content', {}).values():
                Draft202012Validator.check_schema(c['schema'])
        assert (op['security'] == []) == (oid in {'health','redeemInvitation','confirmReset'}), oid

# Validate sample DTOs through local references.
def check(name, value):
    schema = {'$ref': '#/components/schemas/' + name, 'components': {'schemas': schemas}}
    Draft202012Validator(schema, format_checker=FormatChecker()).validate(value)

check('ClockIn', {'storeId': 'store-a'})
check('ClockIn', {'storeId': 'store-b', 'previousSession': {'id': 'session-1','revision':1,'confirmMissingOut':True}})
check('ClockOut', {'storeId':'store-a','sessionId':'session-1','expectedRevision':1})
check('ClockResult', {'event':{'id':'event-1','storeId':'store-a','eventType':'IN','occurredAt':'2026-12-14T09:30:00.000Z'},'session':{'id':'session-1','employeeId':'employee-1','storeId':'store-a','shiftRevisionId':None,'startedAt':'2026-12-14T09:30:00.000Z','endedAt':None,'status':'OPEN','revision':1,'clockInEventId':'event-1','clockOutEventId':None},'previousIncompleteSessionId':None})
check('Error', {'error':{'code':'SHIFT_OVERLAP','messageKey':'errors.SHIFT_OVERLAP','requestId':'00000000-0000-4000-8000-000000000001','details':[{'field':'startAt','code':'OVERLAP'}]}})
dates = {'dateFrom': '2026-12-14', 'dateTo': '2026-12-20'}
check('PublicationRange', dates)
check('PublicationCheck', {'validationToken': 'synthetic-proof'})
check('PublicationInput', {**dates, 'validationToken': 'synthetic-proof'})
invite = {'token': 'synthetic-invite', 'password': 'synthetic-only'}
check('RedeemInvite', {**invite, 'username': 'staff01'})
check('EmployeeCreate', {'displayName': 'Example', 'storeIds': ['store-a']})
for name, value in [
    ('RedeemInvite', invite),
    ('EmployeeCreate', {'displayName': 'Example', 'storeIds': ['store-a'], 'username': 'assigned'}),
    ('PublicationInput', dates),
    ('PublicationRange', {**dates, 'validationToken': 'prior-proof'}),
]:
    try:
        check(name, value)
    except ValidationError:
        continue
    raise AssertionError(f'Invalid {name} accepted')

for method in ('put', 'delete'):
    op = api['paths']['/employees/{employeeId}/availability/overrides'][method]
    required = {(p['in'], p['name']) for p in op['parameters'] if p['required']}
    assert {('query','dateFrom'), ('query','dateTo'), ('header','If-Match')} <= required
catalog = (root / 'endpoints.md').read_text()
entries = re.findall(r'^\| `(GET|PUT|POST|PATCH|DELETE) ([^ `]+)`', catalog, re.M)
assert len(entries) == len(ids)
assert set(entries) == {(method.upper(), path) for path, ops in api['paths'].items() for method in ops}

check('ClosingAction', {'expectedRevisionId':None})
check('AvailabilityDay', {'type':'PARTIAL','windows':[{'startMinute':600,'endMinute':840},{'startMinute':1080,'endMinute':1380}]})
# Client clock cannot be supplied on punch; unknown fields rejected.
try:
    check('ClockIn', {'storeId':'store-a','occurredAt':'2026-12-14T09:30:00Z'})
except ValidationError:
    pass
else:
    raise AssertionError('Unexpected client timestamp accepted')
print(f'PASS: {len(ids)} unique operations, {len(api["paths"])} paths, {len(schemas)} JSON Schema DTOs; all local references and requirement IDs resolve.')
print('PASS: path parameters, authorization declarations, security declarations, precondition response codes and 12 valid/5 invalid DTO examples.')
print(f'Requirement mapping: {len(covered)}/{len(reqs)} functional IDs explicitly tagged; other requirements may be workflow/NFR/open-policy/native-auth concerns, not automatically covered.')
print('IDs without explicit operation tags:', ', '.join(sorted(reqs-covered)) or 'none')
print('LIMITS: not a full OpenAPI conformance validator, run pnpm test separately for Zod parity, no live endpoints, no DB/HTTP security or concurrency execution. Auth cookie/native routes pending actual PoC integration.')
