// LD_PRELOAD extension for linux-wallpaperengine (Wayland).
//
// With "fill" scaling the engine crops wallpapers around their center, so most
// of a phone-shaped wallpaper is never visible. This moves the visible part
// with the mouse, like Wallpaper Engine does on Windows.
//
// Its "fill" does not crop wallpapers narrower than the screen: it adds borders at
// the sides. With WC_COVER set, this enlarges them until they fill the width.
//
// It wraps two exported engine functions by their mangled names, so it needs
// neither the engine's sources nor its headers.

#define _GNU_SOURCE
#include <dlfcn.h>
#include <math.h>
#include <stdbool.h>
#include <stdlib.h>
#include <time.h>

#define UPDATE_UVS "_ZN15WallpaperEngine6Render10CWallpaper9updateUVsERKN3glm3vecILi4EiLNS2_9qualifierE0EEEb"
#define UPDATE_MOUSE "_ZN15WallpaperEngine6Render10Wallpapers6CScene11updateMouseERKN3glm3vecILi4EiLNS3_9qualifierE0EEE"

// Wallpapers that already show more than this fraction stay centered.
#define MAX_VISIBLE 0.8f
// Fraction of the screen at each edge where the pan is already at its end.
#define EDGE 0.08
// Seconds the pan takes to cover ~63% of the distance to the mouse.
#define SMOOTHING 0.18

typedef struct { double x, y; } Vec2d;
typedef struct { float x, y; } Vec2f;
typedef struct { float ustart, uend, vstart, vend; } UVs; // first member of WallpaperState
typedef struct { int x, y, width, height; } Viewport;

typedef void *(*Getter)(const void *);

static void *engineSymbol(const char *name) {
  return dlsym(RTLD_DEFAULT, name);
}

static double clamp01(double value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

static double withEdge(double value) {
  return clamp01((value - EDGE) / (1 - 2 * EDGE));
}

static bool readMouse(const void *wallpaper, Vec2d *mouse) {
  static Getter getContext, getInputContext, getMouseInput;
  static Vec2d (*getPosition)(const void *);
  static bool resolved;
  if (!resolved) {
    resolved = true;
    getContext = (Getter)engineSymbol("_ZNK15WallpaperEngine6Render7Helpers12ContextAware10getContextEv");
    getInputContext = (Getter)engineSymbol("_ZNK15WallpaperEngine6Render13RenderContext15getInputContextEv");
    getMouseInput = (Getter)engineSymbol("_ZNK15WallpaperEngine5Input12InputContext13getMouseInputEv");
    getPosition = (Vec2d (*)(const void *))engineSymbol("_ZNK15WallpaperEngine5Input7Drivers17WaylandMouseInput8positionEv");
  }
  if (!getContext || !getInputContext || !getMouseInput || !getPosition) {
    return false;
  }
  *mouse = getPosition(getMouseInput(getInputContext(getContext(wallpaper))));
  return true;
}

// Moves the range [start, end], keeping its size and direction.
// position 0 shows the side "start" points to, 1 the opposite one.
static void moveRange(float *start, float *end, double position) {
  const float size = fabsf(*end - *start);
  if (size >= MAX_VISIBLE) {
    return;
  }
  const float offset = (float)position * (1 - size);
  if (*start < *end) {
    *start = offset;
    *end = offset + size;
  } else {
    *start = 1 - offset;
    *end = 1 - offset - size;
  }
}

static void scaleRange(float *start, float *end, float factor) {
  const float center = (*start + *end) / 2;
  *start = center + (*start - center) * factor;
  *end = center + (*end - center) * factor;
}

// A range larger than 1 shows a border. Reducing both by the same factor removes
// it without deforming the picture.
static void cover(UVs *uvs) {
  const float largest = fmaxf(fabsf(uvs->uend - uvs->ustart), fabsf(uvs->vend - uvs->vstart));
  if (largest > 1) {
    scaleRange(&uvs->ustart, &uvs->uend, 1 / largest);
    scaleRange(&uvs->vstart, &uvs->vend, 1 / largest);
  }
}

void updateUVs(void *wallpaper, const Viewport *viewport, bool vflip) __asm__(UPDATE_UVS);
void updateUVs(void *wallpaper, const Viewport *viewport, bool vflip) {
  static void (*original)(void *, const Viewport *, bool);
  static Getter getState;
  static UVs centered, moved;
  static Vec2d pan = {0.5, 0.5};
  static double lastTime;

  if (!original) {
    original = (void (*)(void *, const Viewport *, bool))dlsym(RTLD_NEXT, UPDATE_UVS);
    getState = (Getter)engineSymbol("_ZNK15WallpaperEngine6Render10CWallpaper8getStateEv");
  }
  original(wallpaper, viewport, vflip);

  Vec2d mouse;
  if (!getState || viewport->width <= 0 || viewport->height <= 0 || !readMouse(wallpaper, &mouse)) {
    return;
  }

  // The engine only recalculates the UVs when a size changes. Always start
  // from its own values so rounding errors do not add up.
  UVs *uvs = getState(wallpaper);
  if (uvs->ustart != moved.ustart || uvs->uend != moved.uend
      || uvs->vstart != moved.vstart || uvs->vend != moved.vend) {
    centered = *uvs;
    if (getenv("WC_COVER")) {
      cover(&centered);
    }
  }

  struct timespec now;
  clock_gettime(CLOCK_MONOTONIC, &now);
  const double time = now.tv_sec + now.tv_nsec / 1e9;
  const double step = lastTime > 0 ? 1 - exp((lastTime - time) / SMOOTHING) : 1;
  lastTime = time;

  // The engine reports exactly 0,0 when it does not know where the mouse is.
  if (mouse.x != 0 || mouse.y != 0) {
    pan.x += (withEdge(mouse.x / viewport->width) - pan.x) * step;
    // The mouse Y grows upwards, but "vstart" is the top of the screen.
    pan.y += (withEdge(1 - mouse.y / viewport->height) - pan.y) * step;
  }

  moved = centered;
  moveRange(&moved.ustart, &moved.uend, pan.x);
  moveRange(&moved.vstart, &moved.vend, pan.y);
  *uvs = moved;
}

// Particles and scripts read a second mouse position whose Y is mirrored
// assuming a centered crop. Mirror it over the whole wallpaper instead, which
// gives the same result when the crop is centered.
void updateMouse(void *scene, const Viewport *viewport) __asm__(UPDATE_MOUSE);
void updateMouse(void *scene, const Viewport *viewport) {
  static void (*original)(void *, const Viewport *);
  static Getter getPosition, getNormalized;
  if (!original) {
    original = (void (*)(void *, const Viewport *))dlsym(RTLD_NEXT, UPDATE_MOUSE);
    getPosition = (Getter)engineSymbol("_ZNK15WallpaperEngine6Render10Wallpapers6CScene16getMousePositionEv");
    getNormalized = (Getter)engineSymbol("_ZNK15WallpaperEngine6Render10Wallpapers6CScene26getMousePositionNormalizedEv");
  }
  original(scene, viewport);
  if (getPosition && getNormalized) {
    ((Vec2f *)getNormalized(scene))->y = 1 - ((const Vec2f *)getPosition(scene))->y;
  }
}
