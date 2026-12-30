// Entry point: get the current prices and stock first, then start the shop.
import './style.css';
import { loadStore } from './store.js';

loadStore().then(() => import('./main.js'));
