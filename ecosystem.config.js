module.exports = {
  apps: [
    {
      name: 'cf-admin-portal',
      script: 'node_modules/next/dist/bin/next',
      args: 'start',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
    },
    {
      name: 'cf-auto-block-cron',
      script: 'scripts/auto-block-runner.js',
      cron_restart: '*/10 * * * *',
      autorestart: false,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
