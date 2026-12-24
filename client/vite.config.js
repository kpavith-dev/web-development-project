import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const vendor = (...packages) => new RegExp(`[\\\\/]node_modules[\\\\/](?:${packages.join('|')})[\\\\/]`);

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: '0.0.0.0',
    proxy: {
      '/api': 'http://127.0.0.1:5000',
      // Vehicle photos stored by the local storage driver are served by Express.
      '/uploads': 'http://127.0.0.1:5000'
    }
  },
  build: {
    rolldownOptions: {
      output: {
        // Split large, rarely-changing vendor code into separately cached chunks.
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: vendor('react', 'react-dom', 'react-router', 'react-router-dom', 'scheduler') },
            { name: 'vendor-charts', test: vendor('chart\\.js', 'react-chartjs-2', '@kurkle') },
            { name: 'vendor-ui', test: vendor('react-icons', 'react-toastify') }
          ]
        }
      }
    }
  }
});
