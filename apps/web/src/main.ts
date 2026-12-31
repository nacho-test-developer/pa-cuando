import Framework7 from 'framework7/lite-bundle';
import Framework7Svelte from 'framework7-svelte';
import { mount } from 'svelte';
import 'framework7/css/bundle';
import 'framework7-icons/css/framework7-icons.css';
import './app.css';
import App from './App.svelte';
// Se carga al inicio para no perder el aviso de instalación del navegador.
import './lib/install.svelte.ts';

Framework7.use(Framework7Svelte);

mount(App, { target: document.getElementById('app')! });
