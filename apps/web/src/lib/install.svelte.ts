import { f7 } from 'framework7-svelte';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

const standalone =
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

let promptEvent = $state<InstallPromptEvent | null>(null);
let installed = $state(standalone);

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  promptEvent = event as InstallPromptEvent;
});
window.addEventListener('appinstalled', () => {
  installed = true;
});

export const install = {
  get available() {
    return !installed && (promptEvent !== null || f7.device?.ios || f7.device?.android);
  },

  async run() {
    if (promptEvent) {
      const event = promptEvent;
      // El navegador solo permite usar cada aviso una vez.
      promptEvent = null;
      await event.prompt();
      return;
    }
    f7.dialog.alert(
      f7.device.ios
        ? 'En Safari, toca Compartir y luego «Agregar a inicio».'
        : 'Abre el menú ⋮ del navegador y elige «Instalar app» o «Agregar a pantalla principal».',
      'Instalar Pa’ cuándo',
    );
  },
};
