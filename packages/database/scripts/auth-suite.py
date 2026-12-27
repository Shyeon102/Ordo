"""Run the original API tests in a disposable copy with only the DB fixture replaced."""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parent.parent
source = Path(sys.argv[1]).resolve()
assert subprocess.check_output(['git', 'rev-parse', '--short=7', 'HEAD'], cwd=source, text=True).strip() == 'df7772b'
assert (source/'src/schema.ts').read_bytes() == (root/'src/schema/auth.ts').read_bytes()
assert (source/'drizzle/0000_complete_lifeguard.sql').read_bytes() == (root/'migrations/0000_complete_lifeguard.sql').read_bytes()
(root/'dist').mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=root/'dist') as folder:
    work = Path(folder)
    for subdir in ('src', 'test'):
        shutil.copytree(source/subdir, work/subdir)
    shutil.copytree(root/'migrations', work/'drizzle')
    (work/'node_modules').mkdir()
    (work/'node_modules/hono').symlink_to(source/'node_modules/hono', target_is_directory=True)
    shutil.copyfile(root/'src/schema/auth.ts', work/'src/schema.ts')
    config = (source/'vitest.config.mts').read_text()
    config = config.replace('{ cloudflareTest }', '{ cloudflareTest, readD1Migrations }')
    config = config.replace('cloudflareTest({', """cloudflareTest({
      miniflare: { bindings: { MIGRATIONS: await readD1Migrations('./drizzle') } },""")
    (work/'vitest.config.mts').write_text(config)
    helpers = work/'test/helpers.ts'
    code = helpers.read_text().replace("import schemaSql from '../drizzle/0000_complete_lifeguard.sql?raw';",
                                       "import { reset, applyD1Migrations } from 'cloudflare:test';")
    # The legacy HTTP suite creates only Auth users. Give each a synthetic Ordo
    # principal in this isolated database. Real redemption is tested in auth.test.ts.
    helpers.write_text(code[:code.index('let ready:')] + """
export async function freshDb(e: Env = baseEnv()) {
  await reset();
  await applyD1Migrations(e.DB,env.MIGRATIONS);
  await e.DB.prepare("INSERT INTO organizations VALUES('test','Synthetic','ACTIVE',0,0)").run();
  await e.DB.prepare(`CREATE TRIGGER synthetic_fixture AFTER INSERT ON user BEGIN
    INSERT INTO users(id,organization_id,auth_user_id,display_name,status,created_at,updated_at)
      VALUES(NEW.id,'test',NEW.id,'Demo','ACTIVE',0,0);
  END`).run();
}
""" + code[code.index('export class Jar'):])
    subprocess.run([root/'node_modules/.bin/vitest', 'run'], cwd=work, check=True)
