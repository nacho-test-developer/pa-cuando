import { f7 } from 'framework7-svelte';

export function toast(text: string) {
  const instance = f7.toast.create({
    text,
    position: 'center',
    closeTimeout: 2000,
    destroyOnClose: true,
  });
  instance.el.setAttribute('role', 'status');
  instance.open();
}
