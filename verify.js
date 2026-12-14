const {digest}=require('./engine')
const {hash,ms,...record}=JSON.parse(require('fs').readFileSync(process.argv[2],'utf8'))
if(digest(record)!==hash)throw Error('Audit content changed')
console.log('Verified',hash)
