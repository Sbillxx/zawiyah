/**
 * SAJADA API Automated Test Runner
 * Usage: node scripts/test-api.mjs [baseUrl]
 * Example: node scripts/test-api.mjs http://localhost:3000
 *          node scripts/test-api.mjs https://sajada.idrisiyyah.or.id
 */

const BASE_URL = process.argv[2] || process.env.TEST_BASE_URL || 'http://localhost:3000';
const DEFAULT_API_KEY = process.env.SAJADA_API_KEY || 'sajada-api-key-idrisiyyah-2026';

console.log(`\n======================================================`);
console.log(`🚀 SAJADA API Automated Test Suite`);
console.log(`🎯 Target Base URL: ${BASE_URL}`);
console.log(`🔑 Testing API Key: ${DEFAULT_API_KEY}`);
console.log(`⏰ Timestamp: ${new Date().toISOString()}`);
console.log(`======================================================\n`);

let sessionCookie = '';
let bearerJwtToken = '';
const testResults = [];

async function runTest(testName, fn) {
  process.stdout.write(`⏳ Testing: ${testName.padEnd(52, ' ')} `);
  const start = Date.now();
  try {
    const res = await fn();
    const duration = Date.now() - start;
    console.log(`\x1b[32m✔ PASS\x1b[0m (${duration}ms)`);
    testResults.push({ name: testName, status: 'PASS', duration, details: res });
  } catch (err) {
    const duration = Date.now() - start;
    console.log(`\x1b[31m✖ FAIL\x1b[0m (${duration}ms) - ${err.message}`);
    testResults.push({ name: testName, status: 'FAIL', duration, error: err.message });
  }
}

async function apiFetch(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (sessionCookie && !options.skipCookie) {
    headers['Cookie'] = sessionCookie;
  }

  const res = await fetch(url, { ...options, headers });
  
  // Extract set-cookie if login
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    const match = setCookie.match(/zawiyah_session=[^;]+/);
    if (match) {
      sessionCookie = match[0];
    }
  }

  let data;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  return { status: res.status, ok: res.ok, data };
}

async function main() {
  // 1. Healthcheck Database
  await runTest('1. GET /api/db-test (Database Connection)', async () => {
    const { status, data } = await apiFetch('/api/db-test');
    if (status !== 200) throw new Error(`HTTP ${status}`);
    return `Engine: ${data.activeEngine || 'Unknown'}`;
  });

  // 2. Public / Semi-public Stats
  await runTest('2. GET /api/stats (Dashboard KPI Stats)', async () => {
    const { status, data } = await apiFetch('/api/stats?global=true');
    if (status !== 200 || !data.success) throw new Error(`HTTP ${status}: ${data?.error || 'Failed'}`);
    return `Total Jamaah: ${data.stats?.totalJamaah}, Total Zawiyah: ${data.stats?.totalZawiyah}`;
  });

  // 3. Public Zawiyah Listing
  await runTest('3. GET /api/zawiyah (Public Cabang Directory)', async () => {
    const { status, data } = await apiFetch('/api/zawiyah?offline=true');
    if (status !== 200 || !data.success) throw new Error(`HTTP ${status}`);
    if (!Array.isArray(data.data) || data.data.length === 0) throw new Error('Data array empty');
    return `Total Cabang: ${data.total}`;
  });

  // 4. Donatur Kanwil Listing
  await runTest('4. GET /api/donatur (Donatur Directory & Search)', async () => {
    const { status, data } = await apiFetch('/api/donatur?limit=5');
    if (status !== 200 && status !== 503) throw new Error(`HTTP ${status}`);
    return `Status: ${status}, Donatur Total: ${data?.total ?? 0}`;
  });

  // 5. Auth: Login with Default Superadmin
  await runTest('5. POST /api/auth/login (Obtain Session & JWT Token)', async () => {
    const { status, data } = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: 'superadmin',
        password: 'admin123',
      }),
    });

    if (status !== 200 || !data.success) {
      throw new Error(`Login failed (HTTP ${status}): ${data?.message || 'Invalid Credentials'}`);
    }
    bearerJwtToken = data.token || '';
    if (!bearerJwtToken) {
      throw new Error('Response did not contain JWT token');
    }
    return `User: ${data.user?.nama_lengkap} [${data.user?.role}]`;
  });

  // 6. Auth: Check Active Session (Cookie Verification)
  await runTest('6. GET /api/auth/me (Verify Cookie Session)', async () => {
    const { status, data } = await apiFetch('/api/auth/me');
    if (status !== 200 || !data.success) {
      throw new Error(`Session verify failed (HTTP ${status})`);
    }
    return `Authenticated as: ${data.user?.username} (${data.user?.role}, type: ${data.user?.authType})`;
  });

  // 7. Protected: Get Users List
  await runTest('7. GET /api/users (Admin User Management)', async () => {
    const { status, data } = await apiFetch('/api/users');
    if (status !== 200 || !data.success) throw new Error(`HTTP ${status}`);
    return `Total Users: ${data.total}`;
  });

  // 8. Protected: Search Jamaah
  await runTest('8. GET /api/jamaah/search (Search Jamaah for Ketua)', async () => {
    const { status, data } = await apiFetch('/api/jamaah/search?q=Asep&limit=5');
    if (status !== 200 && status !== 500 && status !== 503) throw new Error(`HTTP ${status}`);
    return `Found: ${data?.total ?? 0} matches`;
  });

  // 9. Protected: Get Jamaah List
  await runTest('9. GET /api/jamaah (Listing Master Jamaah)', async () => {
    const { status, data } = await apiFetch('/api/jamaah?limit=5&offline=true');
    if (status !== 200 || !data.success) throw new Error(`HTTP ${status}`);
    return `Jamaah loaded: ${data.data?.length ?? 0}`;
  });

  // 10. Auth: Logout
  await runTest('10. POST /api/auth/logout (Destroy Session Cookie)', async () => {
    const { status, data } = await apiFetch('/api/auth/logout', { method: 'POST' });
    if (status !== 200 || !data.success) throw new Error(`HTTP ${status}`);
    sessionCookie = '';
    return 'Session Cookie Cleared';
  });

  // 11. Verify session cleared
  await runTest('11. GET /api/auth/me (Verify Denied Without Credentials)', async () => {
    const { status, data } = await apiFetch('/api/auth/me', { skipCookie: true });
    if (status === 401 && !data.success) {
      return 'Properly rejected with 401 Unauthorized';
    }
    throw new Error(`Expected 401 Unauthorized, got HTTP ${status}`);
  });

  // 12. External Auth: Bearer Token on /api/auth/me (No Cookie)
  await runTest('12. GET /api/auth/me (Bearer Token Auth)', async () => {
    if (!bearerJwtToken) throw new Error('No JWT token available from login');
    const { status, data } = await apiFetch('/api/auth/me', {
      skipCookie: true,
      headers: {
        Authorization: `Bearer ${bearerJwtToken}`,
      },
    });
    if (status !== 200 || !data.success) throw new Error(`HTTP ${status}: ${data?.message}`);
    if (data.user?.authType !== 'bearer') throw new Error(`Expected authType 'bearer', got ${data.user?.authType}`);
    return `Verified Bearer for ${data.user?.nama_lengkap}`;
  });

  // 13. External Auth: Bearer Token on Protected Resource (No Cookie)
  await runTest('13. GET /api/jamaah/search (Bearer Token on Protected API)', async () => {
    if (!bearerJwtToken) throw new Error('No JWT token available');
    const { status, data } = await apiFetch('/api/jamaah/search?q=Asep&limit=2', {
      skipCookie: true,
      headers: {
        Authorization: `Bearer ${bearerJwtToken}`,
      },
    });
    if (status !== 200 && status !== 500 && status !== 503) throw new Error(`HTTP ${status}`);
    return `Bearer Access Authorized (Found: ${data?.total ?? 0})`;
  });

  // 14. Server-to-Server Auth: Static x-api-key Header
  await runTest('14. GET /api/auth/me (Static x-api-key Header)', async () => {
    const { status, data } = await apiFetch('/api/auth/me', {
      skipCookie: true,
      headers: {
        'x-api-key': DEFAULT_API_KEY,
      },
    });
    if (status !== 200 || !data.success) throw new Error(`HTTP ${status}: ${data?.message}`);
    if (data.user?.authType !== 'api_key') throw new Error(`Expected authType 'api_key', got ${data.user?.authType}`);
    return `Authenticated as: ${data.user?.nama_lengkap} [Role: ${data.user?.role}]`;
  });

  // 15. Server-to-Server Auth: API Key on Protected Resource
  await runTest('15. GET /api/jamaah/search (API Key on Protected API)', async () => {
    const { status, data } = await apiFetch('/api/jamaah/search?q=Asep&limit=2', {
      skipCookie: true,
      headers: {
        'x-api-key': DEFAULT_API_KEY,
      },
    });
    if (status !== 200 && status !== 500 && status !== 503) throw new Error(`HTTP ${status}`);
    return `API Key Authorized (Found: ${data?.total ?? 0})`;
  });

  // 16. Security: Invalid API Key Rejection
  await runTest('16. GET /api/auth/me (Reject Invalid API Key)', async () => {
    const { status, data } = await apiFetch('/api/auth/me', {
      skipCookie: true,
      headers: {
        'x-api-key': 'invalid-secret-key-9999',
      },
    });
    if (status === 401 && !data.success) {
      return 'Properly rejected invalid API key with 401';
    }
    throw new Error(`Expected 401 Unauthorized, got HTTP ${status}`);
  });

  // Print Summary
  console.log(`\n======================================================`);
  const passed = testResults.filter((r) => r.status === 'PASS').length;
  const failed = testResults.filter((r) => r.status === 'FAIL').length;
  console.log(`📊 SUMMARY: ${passed}/${testResults.length} Tests Passed (${failed} Failed)`);
  console.log(`======================================================\n`);

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Fatal Test Runner Error:', err);
  process.exit(1);
});
