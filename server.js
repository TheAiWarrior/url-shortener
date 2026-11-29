import { createApp } from './app.js';

const PORT = process.env.PORT || 3000;
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');

createApp({ baseUrl: BASE_URL }).listen(PORT, () => {
  console.log(`URL shortener running at ${BASE_URL}`);
});
