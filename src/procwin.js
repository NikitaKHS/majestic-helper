import { mount } from 'svelte';
import './styles/app.css';
import ProcWindow from './ProcWindow.svelte';

document.body.classList.add('procwin');
mount(ProcWindow, { target: document.getElementById('root') });
