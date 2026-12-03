const {defineConfig,devices}=require('@playwright/test');
module.exports=defineConfig({
  testDir:'./tests/mobile',
  testMatch:'**/*.spec.cjs',
  timeout:60000,
  retries:process.env.CI?1:0,
  workers:1,
  reporter:[['list'],['json',{outputFile:'mobile-qa-report.json'}]],
  use:{
    baseURL:'http://127.0.0.1:3000',
    trace:'on-first-retry',
    screenshot:'only-on-failure'
  },
  projects:[
    {name:'android-chromium',
      use:{...devices['Pixel 7'],browserName:'chromium'}},
    {name:'iphone-webkit',
      use:{...devices['iPhone 14'],browserName:'webkit'}}
  ],
  webServer:{
    command:'npm start',
    url:'http://127.0.0.1:3000/api/health',
    reuseExistingServer:!process.env.CI,
    timeout:60000
  }
});
