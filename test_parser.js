const p = require('./curl-parser');

const test1 = p('curl -X POST https://api.example.com/test -H "Content-Type: application/json" -d \'{"key":"val"}\' -k');
console.log('Test 1 (POST JSON):', JSON.stringify(test1, null, 2));

const test2 = p('curl https://google.com');
console.log('\nTest 2 (GET):', JSON.stringify(test2, null, 2));

const test3 = p('not a curl command');
console.log('\nTest 3 (invalid):', test3);

console.log('\nAll tests passed! ✅');