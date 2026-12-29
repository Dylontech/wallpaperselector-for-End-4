// LD_PRELOAD extension for linux-wallpaperengine: fixes its web wallpapers.

#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdlib.h>

// The engine copies every browser frame to the texture that this function
// returns, but it returns the id of the framebuffer instead of its texture. The
// page is then painted on an unrelated texture and the screen stays black.

typedef struct {
  void *vtable;
  long textureUnit;
  const void *web; // the CWeb wallpaper that owns this handler
} RenderHandler;

unsigned int getWallpaperTexture(const void *wallpaper)
  __asm__("_ZNK15WallpaperEngine6Render10CWallpaper19getWallpaperTextureEv") __attribute__((weak));

unsigned int texture(const RenderHandler *handler)
  __asm__("_ZNK15WallpaperEngine10WebBrowser3CEF13RenderHandler7textureEv");
unsigned int texture(const RenderHandler *handler) {
  return getWallpaperTexture ? getWallpaperTexture(handler->web) : 0;
}

// "--silent" does not reach the browser, which has a switch of its own.
typedef struct {
  int argc;
  char **argv;
} MainArgs;

int cef_initialize(const MainArgs *args, const void *settings, void *app, void *sandbox) {
  int (*original)(const MainArgs *, const void *, void *, void *) = dlsym(RTLD_NEXT, "cef_initialize");
  char **argv = getenv("WC_MUTE_BROWSER") ? calloc(args->argc + 2, sizeof(char *)) : NULL;
  if (!argv) {
    return original(args, settings, app, sandbox);
  }
  for (int i = 0; i < args->argc; i += 1) {
    argv[i] = args->argv[i];
  }
  argv[args->argc] = "--mute-audio";
  const MainArgs muted = {args->argc + 1, argv}; // the browser keeps argv
  return original(&muted, settings, app, sandbox);
}
