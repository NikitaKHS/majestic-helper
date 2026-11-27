import { mount } from 'svelte';
import './styles/app.css';
import App from './App.svelte';
import { AppState } from './lib/app.svelte.js';

const target = document.getElementById('root');
target.textContent = ''; // убрать заставку из index.html
const app = new AppState();
mount(App, { target, props: { app } });

// для отладки в devtools превью
if (import.meta.env.DEV) window.__app = app;
