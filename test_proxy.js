const http = require('http');

async function test() {
  const reqData = JSON.stringify({ url: 'https://bancodebogota-corner-invoice-stg-col.cmsw.com' });
  const reqOptions = {
    hostname: '127.0.0.1',
    port: 3000,
    path: '/api/send-single',
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': reqData.length }
  };
  
  const req = http.request(reqOptions, (res) => {
    let body = '';
    res.on('data', d => body += d);
    res.on('end', () => {
      console.log('--- send-single done ---');
      
      http.get('http://127.0.0.1:3000/favicon.ico', (proxyRes) => {
        console.log('--- proxy hit done ---');
        console.log('Status:', proxyRes.statusCode);
      });
    });
  });
  req.write(reqData);
  req.end();
}
test();
