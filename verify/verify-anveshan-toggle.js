/**
 * verify-anveshan-toggle.js
 * --------------------------
 * Checks the web app against the VITE_IS_ENABLED_ANVESHAN value it was built with.
 * The backend is faked inside the browser, so only the web app needs to be running.
 *
 *   1. Build and serve the web app with the toggle under test, for example:
 *        VITE_IS_ENABLED_ANVESHAN=false npx vite build && npx vite preview --port 4173
 *   2. Run this script with the same value:
 *        EXPECT_ANVESHAN=false APP_URL=http://localhost:4173 node verify/verify-anveshan-toggle.js
 *
 * Covers staff navigation and mode switcher, the anveshanScope query parameter, direct
 * navigation to Anveshan-only routes, the public home/ask/answers/phase-gate pages for an
 * account flagged as Anveshan, and the ?isAnveshan=true login page.
 */
const fs = require('fs')
const path = require('path')
const puppeteer = require('puppeteer-core')

const EXPECT = process.env.EXPECT_ANVESHAN
if (EXPECT !== 'true' && EXPECT !== 'false') {
  console.error('Set EXPECT_ANVESHAN to "true" or "false" (the value the web app was built with).')
  process.exit(1)
}
const ENABLED = EXPECT === 'true'
const APP_URL = process.env.APP_URL || 'http://localhost:4173'
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const SHOT_DIR = process.env.SHOT_DIR || path.join(__dirname, `anveshan-toggle-${EXPECT}`)

const STAFF = {
  id: '64b000000000000000000001', name: 'Staff Admin', mobileNumber: '9000000001', role: 'super_admin',
  verificationStatus: 'verified', isAnveshanUser: false, consentGiven: true,
}
// An account the backend once flagged as Anveshan; with the toggle off it must behave as a regular user.
const FLAGGED_USER = {
  id: '64b000000000000000000002', name: 'Asha', mobileNumber: '9000000002', role: 'user', category: 'anveshan_user',
  state: 'Kerala', district: 'Thrissur', block: 'Ollur', village: 'Ollur', languagePreference: 'en',
  verificationStatus: 'verified', isAnveshanUser: true, consentGiven: true, profileCompleted: true,
}
const MILESTONE = {
  completed: false, submissionsCompleted: false, feedbackSubmitted: true,
  requirements: { questions: 5, crop: 1, weed: 1, pest: 1, disease: 1, answers: 2 },
  progress: { questions: 1, crop: 0, weed: 0, pest: 0, disease: 0, answers: 0 },
}
// A generic list/detail shape; pages only need it to render without crashing.
const EMPTY = { items: [], data: [], total: 0, page: 1, limit: 20, pages: 0, totalPages: 0 }

const results = []
function check(name, actual, expected) {
  const pass = actual === expected
  results.push({ name, pass, actual, expected })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`)
}

function mockResponse(pathname, user) {
  if (pathname.endsWith('/auth/me')) return { user }
  if (pathname.endsWith('/questions/anveshan-milestone/me')) return MILESTONE
  if (pathname.endsWith('/questions/stats/me')) {
    return ENABLED && user.isAnveshanUser
      ? { dailyLimit: null, remainingToday: null, unlimited: true, dailyCount: 0, totalApproved: 0, maxQuestionChars: 500 }
      : { dailyLimit: 20, remainingToday: 19, unlimited: false, dailyCount: 1, totalApproved: 0, maxQuestionChars: 500 }
  }
  if (pathname.endsWith('/agri-entities/filter-users')) return []
  if (pathname.includes('/stats')) return { total: 0, testers: 0, anveshan: 0, nonAnveshan: 0 }
  return EMPTY
}

async function openSession(browser, user) {
  const page = await browser.newPage()
  await page.setViewport({ width: 1366, height: 900 })
  const apiCalls = []
  await page.setRequestInterception(true)
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (!url.pathname.includes('/api/v1/')) return req.continue()
    const origin = req.headers().origin || APP_URL
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': '*, Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    }
    if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: cors })
    apiCalls.push(`${req.method()} ${url.pathname}${url.search}`)
    if (!user) return req.respond({ status: 401, headers: cors, contentType: 'application/json', body: '{"message":"Unauthorized"}' })
    req.respond({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(mockResponse(url.pathname, user)) })
  })
  await page.goto(`${APP_URL}/login`, { waitUntil: 'domcontentloaded' })
  await page.evaluate((u) => {
    localStorage.clear()
    if (!u) return
    localStorage.setItem('access_token', 'test-access-token')
    localStorage.setItem('refresh_token', 'test-refresh-token')
    localStorage.setItem('auth_user', JSON.stringify({ ...u, token: 'test-access-token' }))
  }, user)
  return { page, apiCalls }
}

const settle = (ms = 1200) => new Promise((resolve) => setTimeout(resolve, ms))

async function visit(page, route) {
  await page.goto(`${APP_URL}${route}`, { waitUntil: 'networkidle0', timeout: 30000 }).catch(() => undefined)
  await settle()
  return new URL(page.url()).pathname
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) })
}

const hasSelector = (page, selector) => page.$(selector).then(Boolean)
// Endpoints the backend answers with 404 when IS_ENABLED_ANVESHAN=false.
const ANVESHAN_ONLY_API = /\/(agri-entities|feedbacks\/anveshan|questions\/anveshan-|users\/me\/anveshan|admin\/users\/[^/]+\/anveshan)|\/anveshan-answer/
const hasText = (page, text) => page.evaluate((t) => document.body.innerText.includes(t), text)

async function verifyStaff(browser) {
  const { page, apiCalls } = await openSession(browser, STAFF)

  // The questions page is the landing page here: the dashboard needs far richer API data than this fake backend returns.
  check('staff: questions page opens', await visit(page, '/questions'), '/questions')
  await shot(page, 'staff-questions-landing')
  check('staff: sidebar rendered', await hasSelector(page, 'a[href="/questions"]'), true)
  check('staff: Anveshan mode switcher in header', await hasSelector(page, '[aria-label="Anveshan mode"]'), ENABLED)
  check('staff: Agri Entities link in sidebar', await hasSelector(page, 'a[href="/agri-entities"]'), ENABLED)
  check('staff: App Feedback link in sidebar', await hasSelector(page, 'a[href="/feedbacks"]'), ENABLED)

  check('staff: direct /agri-entities', await visit(page, '/agri-entities'), ENABLED ? '/agri-entities' : '/dashboard')
  check('staff: direct /feedbacks', await visit(page, '/feedbacks'), ENABLED ? '/feedbacks' : '/dashboard')
  check(
    'staff: direct /users/:id/anveshan',
    await visit(page, `/users/${FLAGGED_USER.id}/anveshan`),
    ENABLED ? `/users/${FLAGGED_USER.id}/anveshan` : `/users/${FLAGGED_USER.id}`,
  )

  // The mode lives in memory and resets on reload, so it is changed in the header and the
  // next page is opened through the sidebar.
  await visit(page, '/users')
  if (ENABLED) {
    await page.click('[aria-label="Anveshan mode"]')
    await settle(400)
    const options = await page.$$('[role="option"]')
    for (const option of options) {
      if ((await option.evaluate((el) => el.textContent)).trim() === 'Anveshan users') await option.click()
    }
    await settle(400)
  }
  apiCalls.length = 0
  await page.click('a[href="/questions"]')
  await settle(2000)
  await shot(page, 'staff-questions')
  const scoped = apiCalls.filter((call) => call.includes('anveshanScope='))
  check('staff: list requests carry anveshanScope', scoped.length > 0, ENABLED)
  if (ENABLED) check('staff: anveshanScope value after choosing Anveshan users', scoped.every((c) => c.includes('anveshanScope=only')), true)

  if (!ENABLED) {
    apiCalls.length = 0
    for (const route of ['/users', '/reviews', '/wallets', '/dashboard']) await visit(page, route)
    check('staff: no request on any staff page carries anveshanScope', apiCalls.some((c) => c.includes('anveshanScope')), false)
  }
  if (!ENABLED) {
    apiCalls.length = 0
    for (const route of ['/questions', '/users', '/reviews', '/wallets', '/admin/faqs']) await visit(page, route)
    const anveshanCalls = [...new Set(apiCalls.filter((c) => ANVESHAN_ONLY_API.test(c)))]
    check('staff: no Anveshan-only endpoint is called' + (anveshanCalls.length ? ` [${anveshanCalls.join(', ')}]` : ''), anveshanCalls.length, 0)
  }
  await page.close()
}

async function verifyPublicUser(browser) {
  const { page, apiCalls } = await openSession(browser, FLAGGED_USER)

  check('public: home opens', await visit(page, '/home'), '/home')
  await shot(page, 'public-home')
  check('public: milestone requested on home', apiCalls.some((c) => c.includes('/anveshan-milestone/me')), ENABLED)
  check('public: Anveshan tagline shown', await hasText(page, 'Ground Truth Module'), ENABLED)

  check('public: ask page opens', await visit(page, '/home/ask'), '/home/ask')
  await shot(page, 'public-ask')
  const tabCount = await page.$$eval('[role="tab"]', (tabs) => tabs.length)
  check('public: crop/weed/pest/disease submission tabs on ask page', tabCount > 1, ENABLED)

  check('public: questions page opens', await visit(page, '/home/questions'), '/home/questions')
  check('public: profile page opens', await visit(page, '/home/profile'), '/home/profile')
  await shot(page, 'public-profile')

  check('public: direct /home/anveshan-answers', await visit(page, '/home/anveshan-answers'), ENABLED ? '/home/anveshan-answers' : '/home')
  const gatePath = await visit(page, '/home/anveshan-phase-gate')
  check('public: direct /home/anveshan-phase-gate', gatePath === '/home/anveshan-phase-gate', ENABLED)

  apiCalls.length = 0
  await visit(page, '/home')
  check('public: no Anveshan endpoint is called', apiCalls.some((c) => /anveshan/i.test(c)), ENABLED)
  await page.close()
}

async function verifyLogin(browser) {
  const { page } = await openSession(browser, null)
  check('login: ?isAnveshan=true opens the login page', await visit(page, '/login?isAnveshan=true'), '/login')
  await shot(page, 'login-isAnveshan')
  check('login: Anveshan branding with ?isAnveshan=true', await hasText(page, 'Ground Truth Module'), ENABLED)
  await page.close()
}

async function main() {
  fs.mkdirSync(SHOT_DIR, { recursive: true })
  console.log(`Checking ${APP_URL} (built with VITE_IS_ENABLED_ANVESHAN=${EXPECT})\n`)
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  })
  try {
    await verifyStaff(browser)
    await verifyPublicUser(browser)
    await verifyLogin(browser)
  } finally {
    await browser.close()
  }
  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots: ${SHOT_DIR}`)
  if (failed.length) process.exit(1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
