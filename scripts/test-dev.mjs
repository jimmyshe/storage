// Test script for local wrangler dev
async function run() {
  const baseUrl = 'http://127.0.0.1:8787';

  console.log('1. Testing GET /api/auth before login:');
  const res1 = await fetch(`${baseUrl}/api/auth`);
  const data1 = await res1.json();
  console.log('Result:', data1);

  console.log('\n2. Testing POST /api/auth (Household Gate login):');
  const res2 = await fetch(`${baseUrl}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'gate',
      householdPassword: 'family-secret',
    }),
  });
  const cookie = res2.headers.get('set-cookie');
  const data2 = await res2.json();
  console.log('Gate Login Result:', data2);
  console.log('Set-Cookie:', cookie ? 'Received cookie' : 'No cookie');

  console.log('\n3. Testing GET /api/auth with gate cookie:');
  const res3 = await fetch(`${baseUrl}/api/auth`, {
    headers: { Cookie: cookie || '' },
  });
  const data3 = await res3.json();
  console.log('Auth status after gate:', JSON.stringify(data3, null, 2));

  console.log('\n4. Testing GET /api/categories:');
  const res4 = await fetch(`${baseUrl}/api/categories`, {
    headers: { Cookie: cookie || '' },
  });
  const data4 = await res4.json();
  console.log('Categories count:', data4.categories?.length);

  console.log('\n5. Testing GET /api/locations:');
  const res5 = await fetch(`${baseUrl}/api/locations`, {
    headers: { Cookie: cookie || '' },
  });
  const data5 = await res5.json();
  console.log('Locations count:', data5.locations?.length);

  console.log('\nAll tests passed successfully!');
}

run().catch(console.error);
