module.exports = {
  apps: [
    {
      name: 'tapwin-api',
      cwd: '/var/www/tapwin/backend',
      script: 'server.js',
      instances: 'max',
      exec_mode: 'cluster',
      env_production: {
        NODE_ENV: 'production',
        PORT: 5000,
      },
      error_file: '/var/log/tapwin/api-error.log',
      out_file: '/var/log/tapwin/api-out.log',
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      max_memory_restart: '512M',
      restart_delay: 3000,
      watch: false,
    },
    {
      name: 'tapwin-web',
      cwd: '/var/www/tapwin/frontend',
      script: 'npm',
      args: 'start',
      instances: 2,
      exec_mode: 'cluster',
      env_production: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
      error_file: '/var/log/tapwin/web-error.log',
      out_file: '/var/log/tapwin/web-out.log',
      merge_logs: true,
      max_memory_restart: '512M',
      watch: false,
    },
  ],
};
