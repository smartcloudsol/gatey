import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const require = createRequire(new URL('../../../flow/admin/package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const root = fileURLToPath(new URL('..', import.meta.url));
const mocks = {
  '@smart-cloud/wpsuite-core': `export const backendProfileStorageKey = k => k; export const getConfig = async () => ({}); export const getCustomTranslations = async () => null; export const attachDefaultPluginRuntime = () => {}; export const assertBackendProfileCurrent = () => {}; export const getBackendProfileContext = () => null; export const createBackendProfileStorage = () => ({});`,
  '@wordpress/data': `export const createReduxStore = (name, opts) => ({opts}); export const register = () => {}; export const dispatch = () => ({}); export const select = store => Object.fromEntries(Object.entries(store.opts.selectors).map(([k, f]) => [k, (...args) => f(store.opts.reducer(undefined, {}), ...args)])); export const subscribe = () => () => {};`,
  'aws-amplify': `export const Amplify = {configure(config) {window.oauth = config.Auth.Cognito.loginWith.oauth;}, getConfig() { return {}; }};`,
  'aws-amplify/auth/cognito': `export const cognitoUserPoolsTokenProvider = {setKeyValueStorage() {}};`,
  'aws-amplify/auth': `export async function fetchAuthSession() { if (window.testCase === 'failure') throw Object.assign(new Error('offline'), {name:'TimeoutError'}); return window.testCase === 'valid' ? {tokens:{accessToken:{payload:{exp:Date.now()/1000+60}}}} : {}; } export const signOut = async () => { window.signOutCalls++; }; export const getCurrentUser = async () => ({}); export const fetchMFAPreference = async () => ({}); export const fetchUserAttributes = async () => ({}); export const updateMFAPreference = async () => {};`,
  'aws-amplify/utils': `export const I18n = {};`,
  'aws-amplify/api': `export const del = () => {}; export const get = () => {}; export const head = () => {}; export const patch = () => {}; export const post = () => {}; export const put = () => {};`,
};
const result = await build({absWorkingDir: root, bundle:true, write:false, format:'iife',
  stdin:{resolveDir:root, loader:'ts', contents:`import { initializeGatey, getStoreSelect } from './src/index.ts'; window.startGatey = async () => { const gatey = initializeGatey(); try { const store = await gatey.cognito.store; await Promise.resolve(); const state = getStoreSelect(store).getState(); document.querySelector('#login').hidden = !!state.account.username; return {status:gatey.status, account:state.account, signedIn:state.signedIn}; } catch (e) { await Promise.resolve(); return {status:gatey.status, error:e.message}; } };`},
  plugins:[{name:'controlled-boundaries', setup(b) { b.onResolve({filter:/.*/}, args => mocks[args.path] ? {path:args.path,namespace:'mock'} : undefined); b.onLoad({filter:/.*/,namespace:'mock'}, args => ({contents:mocks[args.path],loader:'js'})); }}],
});
const browser = await chromium.launch({headless:true,args:['--no-sandbox']});
try {
  for (const combined of [false, true]) for (const scenario of ['anonymous','valid','failure']) {
    const page = await browser.newPage();
    await page.route('https://gatey.test/**', route => route.fulfill({contentType:'text/html',body:`<div id="login" hidden><input aria-label="Username"></div>${combined ? '<div id="other-plugin"></div>' : ''}`}));
    await page.goto('https://gatey.test/');
    await page.evaluate(({scenario,combined}) => { window.testCase=scenario; window.signOutCalls=0; localStorage.setItem('gatey_account', JSON.stringify({username:'saved'})); window.WpSuite={plugins:{gatey:{key:'gatey',version:'test',settings:{
      signInPage:'/login/',oauthCallbackUrl:combined?'https://gatey.test/play/':'',
      userPoolConfigurations:{default:{},secondary:{Auth:{Cognito:{userPoolId:'secondary'}}}},
      secondaryUserPoolDomains:scenario==='anonymous'?'gatey.test':'',signUpAttributes:[]},restUrl:'/wp-json/'}},events:{emit(){}}}; if(combined) window.WpSuite.plugins.other={status:'available'}; }, {scenario,combined});
    await page.addScriptTag({content:result.outputFiles[0].text});
    const state = await page.evaluate(() => window.startGatey());
    const configured = await page.evaluate(() => window.oauth);
    assert.deepEqual(configured.redirectSignOut,['https://gatey.test/login/']);
    assert.deepEqual(configured.redirectSignIn,[combined && scenario!=='anonymous'
      ? 'https://gatey.test/play/' : 'https://gatey.test/login/']);
    const cache = await page.evaluate(() => localStorage.getItem('gatey_account'));
    assert.equal(await page.evaluate(() => window.signOutCalls),0);
    if (scenario === 'anonymous') { assert.equal(state.status,'available'); assert.deepEqual(state.account,{}); assert.equal(state.signedIn,false); assert.equal(cache,null); assert.equal(await page.locator('#login').isVisible(),true); }
    if (scenario === 'valid') { assert.equal(state.status,'available'); assert.equal(state.account.username,'saved'); assert.equal(state.signedIn,true); assert.equal(JSON.parse(cache).username,'saved'); }
    if (scenario === 'failure') { assert.equal(state.status,'error'); assert.equal(state.error,'offline'); assert.equal(JSON.parse(cache).username,'saved'); }
    await page.close();
  }
  console.log('Gatey actual core startup: anonymous, valid and transient failure passed in standalone and combined runtime fixtures.');
} finally { await browser.close(); }
