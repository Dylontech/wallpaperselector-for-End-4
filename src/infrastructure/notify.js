import { execFile } from 'node:child_process';

export function notify(message) {
  execFile('notify-send', ['-a', 'Wallpaper Center', 'Wallpaper Center', message], () => {});
}
