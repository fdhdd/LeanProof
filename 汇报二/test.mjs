import {runProfile,toolEntries} from './profile.mjs'
const r=await runProfile('test',[...toolEntries,{id:'suite',name:'./suite.mjs'}])
console.log(r.stdout,r.stderr)
if(!r.stdout?.includes('SUITE PASS'))process.exitCode=1
