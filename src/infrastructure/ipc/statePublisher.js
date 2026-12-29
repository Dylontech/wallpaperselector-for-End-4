import fs from 'node:fs';
import path from 'node:path';

function writeFile(filePath, value) {
  // Rename so a reader never sees half a file.
  fs.writeFileSync(`${filePath}.tmp`, JSON.stringify(value));
  fs.renameSync(`${filePath}.tmp`, filePath);
}

// Mirrors the dashboard state into state.json, and the much larger library into
// library.json only when it changes.
export function createStatePublisher(directory) {
  let lastLibrary = null;
  let lastState = null;

  return function publish({ library, ...state }) {
    try {
      fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
      const serializedLibrary = JSON.stringify(library);
      if (serializedLibrary !== lastLibrary) {
        writeFile(path.join(directory, 'library.json'), library);
        lastLibrary = serializedLibrary;
      }
      const serializedState = JSON.stringify(state);
      if (serializedState !== lastState) {
        writeFile(path.join(directory, 'state.json'), state);
        lastState = serializedState;
      }
    } catch (error) {
      console.error('Could not publish the state:', error.message);
    }
  };
}
