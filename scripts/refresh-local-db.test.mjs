import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,copyFile,chmod,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

// Only these fake clients run. No PostgreSQL server, dump or credentials are used.
const client=`#!/bin/sh
name="\${0##*/}"
[ -z "\${PGHOSTADDR:-}\${PGSERVICE:-}\${PGSERVICEFILE:-}" ] || exit 90
printf '%s %s\\n' "$name" "$*" >> "$MOCK_LOG"
case "$name" in
  psql)
    case "$*" in
      *target_db=*) [ "\${MOCK_PROBE_FAIL:-0}" = 0 ] || exit 41; printf '%s\\n' "\${MOCK_EXISTS-1}" ;;
      *) printf '1\\n' ;;
    esac ;;
  pg_dump)
    [ "\${MOCK_DUMP_FAIL:-0}" = 0 ] || exit 42
    while [ "$#" -gt 0 ]; do
      if [ "$1" = -f ]; then shift; : > "$1"; [ "\${MOCK_EMPTY_BACKUP:-0}" = 1 ] || printf backup > "$1"; break; fi
      shift
    done ;;
  pg_restore)
    if [ "$1" = --list ]; then [ "\${MOCK_BAD_ARCHIVE:-0}" = 0 ] || exit 43
    else [ "\${MOCK_RESTORE_FAIL:-0}" = 0 ] || exit 44; fi ;;
esac
`;
async function fixture(callback) {
  const root=await mkdtemp(join(tmpdir(),'testsaurus-db-refresh-'));
  try {
    for(const path of ['scripts','backend','bin','backups'])await mkdir(join(root,path));
    await copyFile(new URL('./refresh-local-db.sh',import.meta.url),join(root,'scripts/refresh-local-db.sh'));
    for(const name of ['psql','pg_dump','pg_restore','dropdb','createdb']) {
      await writeFile(join(root,'bin',name),client);await chmod(join(root,'bin',name),0o755);
    }
    await writeFile(join(root,'backend/.env'),'DB_HOST=127.0.0.1\nDB_PORT=55442\nDB_USERNAME=local_user\nDB_NAME=local_tests\n');
    await writeFile(join(root,'fixture.dump'),'archive fixture');
    const log=join(root,'commands.log');
    const run=(extra={})=>spawnSync('/bin/sh',[join(root,'scripts/refresh-local-db.sh'),join(root,'fixture.dump')],{
      env:{PATH:'/usr/bin:/bin',HOME:root,TMPDIR:root,PG_BIN_DIR:join(root,'bin'),MOCK_LOG:log,BACKUP_DIR:join(root,'backups'),...extra},encoding:'utf8',timeout:5000,
    });
    const commands=()=>readFile(log,'utf8').catch(()=> '');
    await callback({root,run,commands});
  } finally {await rm(root,{recursive:true,force:true});}
}
for(const host of ['production.example.com','10.1.2.3','postgres'])test(`refuses non-loopback target ${host} before any client call`,()=>fixture(async({run,commands})=>{
  const result=run({DB_HOST:host});assert.notEqual(result.status,0);assert.match(result.stderr,/non-loopback/);assert.equal(await commands(),'');
}));
for(const [env,message] of [
  [{MOCK_PROBE_FAIL:'1'},/existence check failed/],
  [{MOCK_DUMP_FAIL:'1'},null],
  [{MOCK_EMPTY_BACKUP:'1'},/backup is empty/],
  [{MOCK_BAD_ARCHIVE:'1'},null],
  [{KEEP_BACKUPS:'0'},/KEEP_BACKUPS/],
  [{KEEP_BACKUPS:'not-a-number'},/KEEP_BACKUPS/],
  [{DB_NAME:'postgresql://remote/db'},/database name/],
])test(`aborts before drop for ${Object.keys(env)[0]}=${Object.values(env)[0]}`,()=>fixture(async({run,commands})=>{
  const result=run(env);assert.notEqual(result.status,0);if(message)assert.match(result.stderr,message);
  assert.doesNotMatch(await commands(),/^dropdb|^createdb/m);
}));
test('successful refresh backs up before replacement and strips connection-service overrides',()=>fixture(async({run,commands,root})=>{
  const result=run({PGHOSTADDR:'192.0.2.1',PGSERVICE:'production'});assert.equal(result.status,0,result.stderr);
  const log=await commands();assert.ok(log.indexOf('pg_dump ')<log.indexOf('dropdb '));
  assert.match(log,/dropdb .* -- local_tests/);assert.match(log,/psql .*target_db=local_tests/);
  const backups=await readdir(join(root,'backups'));assert.equal(backups.length,1);assert.equal(await readFile(join(root,'backups',backups[0]),'utf8'),'backup');
}));
test('failed restore retains all prior backups and the new safety copy',()=>fixture(async({run,root})=>{
  await writeFile(join(root,'backups/local_tests_pre_refresh_old.dump'),'old backup');
  const result=run({MOCK_RESTORE_FAIL:'1',KEEP_BACKUPS:'1'});assert.notEqual(result.status,0);
  assert.equal((await readdir(join(root,'backups'))).length,2);
}));
test('only a successful empty probe skips the backup for a new database',()=>fixture(async({run,commands})=>{
  const result=run({MOCK_EXISTS:''});assert.equal(result.status,0,result.stderr);
  const log=await commands();assert.doesNotMatch(log,/^pg_dump /m);assert.match(log,/^dropdb /m);
}));
