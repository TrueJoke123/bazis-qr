// PROFI3D — плагин для PRO100 6.x (64 бита): кнопка «PROFI3D ▶ на сайт» в строке меню PRO100
// и пункт «Файл → Экспорт → PROFI3D — выгрузить на сайт».
//
// Что делает по нажатию:
//   1) сам вызывает штатный «Файл → Экспорт → OBJ…» PRO100 и проходит его окна
//      (путь — %LOCALAPPDATA%\PROFI3D\PRO100\<проект>\<проект>.obj, «только выбранное» снято,
//      «копировать текстуры» включено, стены комнаты не выгружаются);
//   2) ждёт окончания экспорта и запускает помощник profi3d.cmd (лежит рядом с плагином),
//      который отдаёт .obj/.mtl/текстуры сайту PROFI3D — сайт входит в аккаунт, переводит модель
//      (js/pro100.js) и сохраняет её в «Мои работы».
//
// Интерфейс плагинов PRO100 (papi.plugins, Delphi safecall, восстановлен по плагину «Новый Раскрой»):
//   экспорт CreateObject(out IInterface);
//   IPlugin       {AAA15D5A-6D02-4CDD-B278-5F2CD96135B6}: getName(out WideString)
//   IExportPlugin {9CAD3FED-94FE-4AC6-A990-6C60496768FD}: IPlugin + getCaption(out WideString), doExport(arg)
//   IInitPlugin   {6F0F1740-5872-4AE9-9C33-9BA6A67E4C14}: IPlugin + init(IApplication)
//   IDonePlugin   {B4DEE719-24E8-4FEB-87B9-A18B9FB5385A}: IPlugin + done()
//
// Сборка: python tools/pro100-plugin/build.py  (zig cc, цель x86_64-windows-gnu).

#define WIN32_LEAN_AND_MEAN
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#include <windows.h>
#include <oleauto.h>
#include <wchar.h>

#define CMD_PROFI3D 0x7D3D   // свой номер команды меню (у PRO100 номера пунктов — до нескольких сотен)

static const GUID IID_IUnknown_ = {0x00000000, 0x0000, 0x0000, {0xC0, 0, 0, 0, 0, 0, 0, 0x46}};
static const GUID IID_IPlugin = {0xAAA15D5A, 0x6D02, 0x4CDD, {0xB2, 0x78, 0x5F, 0x2C, 0xD9, 0x61, 0x35, 0xB6}};
static const GUID IID_IExportPlugin = {0x9CAD3FED, 0x94FE, 0x4AC6, {0xA9, 0x90, 0x6C, 0x60, 0x49, 0x67, 0x68, 0xFD}};
static const GUID IID_IInitPlugin = {0x6F0F1740, 0x5872, 0x4AE9, {0x9C, 0x33, 0x9B, 0xA6, 0xA6, 0x7E, 0x4C, 0x14}};
static const GUID IID_IDonePlugin = {0xB4DEE719, 0x24E8, 0x4FEB, {0x87, 0xB9, 0xA1, 0x8B, 0x9F, 0xB5, 0x38, 0x5A}};

static HMODULE g_self;
static HWND g_main;              // главное окно PRO100 (TMainForm)
static DWORD g_uiThread;
static HHOOK g_hookMsg, g_hookCall;
static volatile LONG g_busy;     // идёт выгрузка
static volatile LONG g_watch;    // запущен поток, следящий за меню

static const wchar_t *TITLE = L"PROFI3D для PRO100";
static const wchar_t *MENU_TEXT = L"PROFI3D \x25B6 на сайт";

// ---------------------------------------------------------------- журнал (для разбора, если что-то пойдёт не так)
static wchar_t g_log[MAX_PATH];
static void logf(const wchar_t *fmt, ...) {
  if (!g_log[0]) return;
  wchar_t buf[1024]; va_list ap; va_start(ap, fmt); _vsnwprintf(buf, 1000, fmt, ap); va_end(ap); buf[1000] = 0;
  SYSTEMTIME t; GetLocalTime(&t);
  wchar_t line[1100]; int n = _snwprintf(line, 1090, L"%02d.%02d %02d:%02d:%02d  %s\r\n", t.wDay, t.wMonth, t.wHour, t.wMinute, t.wSecond, buf);
  HANDLE h = CreateFileW(g_log, FILE_APPEND_DATA, FILE_SHARE_READ | FILE_SHARE_WRITE, NULL, OPEN_ALWAYS, 0, NULL);
  if (h == INVALID_HANDLE_VALUE) return;
  char u8[3400]; int k = WideCharToMultiByte(CP_UTF8, 0, line, n, u8, sizeof u8, NULL, NULL);
  DWORD w; WriteFile(h, u8, k, &w, NULL); CloseHandle(h);
}

static void msg(const wchar_t *text, UINT icon) { MessageBoxW(g_main, text, TITLE, MB_OK | icon | MB_SETFOREGROUND); }

// ---------------------------------------------------------------- окна PRO100
static void lower(wchar_t *s) { CharLowerW(s); }

static BOOL CALLBACK findMain(HWND h, LPARAM lp) {
  DWORD pid; GetWindowThreadProcessId(h, &pid);
  if (pid != GetCurrentProcessId() || !IsWindowVisible(h)) return TRUE;
  wchar_t cls[64]; GetClassNameW(h, cls, 64);
  if (!wcscmp(cls, L"TMainForm")) { *(HWND *)lp = h; return FALSE; }
  return TRUE;
}
static HWND mainWindow(void) {
  if (g_main && IsWindow(g_main)) return g_main;
  HWND h = NULL; EnumWindows(findMain, (LPARAM)&h);
  if (h) { g_main = h; g_uiThread = GetWindowThreadProcessId(h, NULL); }
  return h;
}

typedef struct { HWND list[256]; int n; } WinSet;
static BOOL CALLBACK collectVisible(HWND h, LPARAM lp) {
  WinSet *s = (WinSet *)lp; DWORD pid; GetWindowThreadProcessId(h, &pid);
  if (pid == GetCurrentProcessId() && IsWindowVisible(h) && s->n < 256) s->list[s->n++] = h;
  return TRUE;
}
static int inSet(WinSet *s, HWND h) { for (int i = 0; i < s->n; i++) if (s->list[i] == h) return 1; return 0; }

// Новое видимое окно PRO100 (не из снимка before), у которого в заголовке есть «obj».
typedef struct { WinSet *before; int dialog; HWND found; } FindObj;
static BOOL CALLBACK findObjWin(HWND h, LPARAM lp) {
  FindObj *f = (FindObj *)lp; DWORD pid; GetWindowThreadProcessId(h, &pid);
  if (pid != GetCurrentProcessId() || !IsWindowVisible(h) || inSet(f->before, h)) return TRUE;
  wchar_t cls[64], t[256]; GetClassNameW(h, cls, 64); GetWindowTextW(h, t, 256); lower(t);
  int isDlg = !wcscmp(cls, L"#32770");
  if (isDlg == f->dialog && wcsstr(t, L"obj")) { f->found = h; return FALSE; }
  return TRUE;
}
static HWND waitObjWindow(WinSet *before, int dialog, DWORD ms, const wchar_t *stopFile) {
  for (DWORD t0 = GetTickCount(); GetTickCount() - t0 < ms; Sleep(100)) {
    FindObj f = {before, dialog, NULL}; EnumWindows(findObjWin, (LPARAM)&f);
    if (f.found) return f.found;
    if (stopFile && GetFileAttributesW(stopFile) != INVALID_FILE_ATTRIBUTES) return NULL;
  }
  return NULL;
}

// Окно параметров экспорта (VCL): галочки и кнопка ОК.
typedef struct { HWND ok; int changed; } OptState;
static BOOL CALLBACK setOptions(HWND h, LPARAM lp) {
  OptState *o = (OptState *)lp;
  wchar_t cls[64], t[256]; GetClassNameW(h, cls, 64); GetWindowTextW(h, t, 256); lower(t);
  if (wcsstr(cls, L"CheckBox")) {
    int on = (int)SendMessageW(h, BM_GETCHECK, 0, 0) == BST_CHECKED, want = -1;
    if (wcsstr(t, L"выбран") || wcsstr(t, L"select")) want = 0;          // «только выбранное» — снять
    else if (wcsstr(t, L"текстур") || wcsstr(t, L"textur")) want = 1;    // «копировать текстуры» — включить
    else if (wcsstr(t, L"стен") || wcsstr(t, L"wall")) want = 0;         // «добавить стены» — сайту не нужны
    logf(L"  галочка «%s» = %d, нужно %d", t, on, want);
    if (want >= 0 && on != want) { PostMessageW(h, BM_CLICK, 0, 0); o->changed++; }
  } else if (wcsstr(cls, L"Button")) {
    if (!wcscmp(t, L"ok") || !wcscmp(t, L"ок") || !wcscmp(t, L"&ok")) o->ok = h;
  }
  return TRUE;
}

// Файл дописан, если его можно открыть без совместного доступа.
static int fileClosed(const wchar_t *p) {
  HANDLE h = CreateFileW(p, GENERIC_READ, 0, NULL, OPEN_EXISTING, 0, NULL);
  if (h == INVALID_HANDLE_VALUE) return 0;
  CloseHandle(h); return 1;
}

static void deleteTree(const wchar_t *dir) {
  wchar_t pat[MAX_PATH * 2]; _snwprintf(pat, MAX_PATH * 2, L"%s\\*", dir);
  WIN32_FIND_DATAW fd; HANDLE f = FindFirstFileW(pat, &fd);
  if (f == INVALID_HANDLE_VALUE) return;
  do {
    if (!wcscmp(fd.cFileName, L".") || !wcscmp(fd.cFileName, L"..")) continue;
    wchar_t p[MAX_PATH * 2]; _snwprintf(p, MAX_PATH * 2, L"%s\\%s", dir, fd.cFileName);
    if (fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) { deleteTree(p); RemoveDirectoryW(p); }
    else { SetFileAttributesW(p, FILE_ATTRIBUTE_NORMAL); DeleteFileW(p); }
  } while (FindNextFileW(f, &fd));
  FindClose(f);
}

// ---------------------------------------------------------------- выгрузка
typedef struct { UINT objCmd; wchar_t dir[MAX_PATH]; wchar_t obj[MAX_PATH]; wchar_t mtl[MAX_PATH]; WinSet before; } Job;

static DWORD WINAPI exportThread(LPVOID p) {
  Job *j = (Job *)p;
  HWND main = g_main;
  logf(L"выгрузка: %s", j->obj);

  // 1. Окно «Экспорт в obj» (сохранение файла): путь и «Сохранить».
  HWND dlg = waitObjWindow(&j->before, 1, 15000, NULL);
  if (!dlg) { logf(L"нет окна сохранения OBJ"); msg(L"PRO100 не открыл окно «Экспорт в obj».\n\nВыгрузите вручную: Файл → Экспорт → OBJ…, затем запустите помощник PROFI3D.", MB_ICONWARNING); goto done; }
  Sleep(300);
  if (!SetDlgItemTextW(dlg, 0x47C, j->obj) && !SetDlgItemTextW(dlg, 0x480, j->obj)) logf(L"не нашёл поле имени файла");
  Sleep(150);
  PostMessageW(dlg, WM_COMMAND, MAKEWPARAM(IDOK, BN_CLICKED), (LPARAM)GetDlgItem(dlg, IDOK));
  logf(L"окно сохранения пройдено");

  // 2. Окно параметров (копировать текстуры / только выбранное / стены).
  WinSet b2 = j->before; b2.list[b2.n++] = dlg;
  HWND opt = waitObjWindow(&b2, 0, 15000, j->obj);
  if (opt) {
    Sleep(300);
    OptState o = {0}; EnumChildWindows(opt, setOptions, (LPARAM)&o);
    Sleep(200);
    if (o.ok) PostMessageW(o.ok, BM_CLICK, 0, 0); else PostMessageW(opt, WM_KEYDOWN, VK_RETURN, 0);
    logf(L"окно параметров пройдено (изменено %d, ОК %p)", o.changed, o.ok);
  } else logf(L"окна параметров не было");

  // 3. Ждём окончания: файлы закрыты и лишних окон PRO100 (прогресс) не осталось.
  int okFiles = 0;
  for (DWORD t0 = GetTickCount(); GetTickCount() - t0 < 30 * 60 * 1000; Sleep(500)) {
    if (!IsWindow(main)) goto done;
    if (GetFileAttributesW(j->obj) == INVALID_FILE_ATTRIBUTES) continue;
    WinSet now = {0}; EnumWindows(collectVisible, (LPARAM)&now);
    int extra = 0; for (int i = 0; i < now.n; i++) if (!inSet(&j->before, now.list[i])) extra++;
    if (extra) continue;
    if (fileClosed(j->obj) && (GetFileAttributesW(j->mtl) == INVALID_FILE_ATTRIBUTES || fileClosed(j->mtl))) {
      Sleep(700);
      now.n = 0; EnumWindows(collectVisible, (LPARAM)&now); extra = 0;
      for (int i = 0; i < now.n; i++) if (!inSet(&j->before, now.list[i])) extra++;
      if (!extra && fileClosed(j->obj)) { okFiles = 1; break; }
    }
  }
  if (!okFiles) { logf(L"экспорт не закончился"); msg(L"Экспорт OBJ не закончился или был отменён.", MB_ICONWARNING); goto done; }
  logf(L"экспорт готов");

  // 4. Помощник: отдаёт файлы сайту PROFI3D и открывает сайт.
  {
    wchar_t me[MAX_PATH], cmd[MAX_PATH], line[MAX_PATH * 2 + 64];
    GetModuleFileNameW(g_self, me, MAX_PATH);
    wcscpy(cmd, me); wchar_t *dot = wcsrchr(cmd, L'.'); if (dot) wcscpy(dot, L".cmd");
    if (GetFileAttributesW(cmd) == INVALID_FILE_ATTRIBUTES) {
      logf(L"нет помощника %s", cmd);
      msg(L"Рядом с плагином нет файла profi3d.cmd — переустановите плагин PROFI3D.", MB_ICONERROR); goto done;
    }
    SetEnvironmentVariableW(L"PROFI3D_OBJ", j->obj);
    _snwprintf(line, MAX_PATH * 2 + 60, L"cmd.exe /c \"\"%s\"\"", cmd);
    STARTUPINFOW si = {sizeof si}; PROCESS_INFORMATION pi;
    // Без STARTF_USESHOWWINDOW: иначе Windows спрячет и первое окно помощника. Консоли нет — CREATE_NO_WINDOW.
    BOOL ok = CreateProcessW(NULL, line, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, j->dir, &si, &pi);
    SetEnvironmentVariableW(L"PROFI3D_OBJ", NULL);
    if (ok) { CloseHandle(pi.hThread); CloseHandle(pi.hProcess); logf(L"помощник запущен"); }
    else { logf(L"не запустился помощник: %lu", GetLastError()); msg(L"Не удалось запустить помощник PROFI3D.", MB_ICONERROR); }
  }
done:
  HeapFree(GetProcessHeap(), 0, j);
  InterlockedExchange(&g_busy, 0);
  return 0;
}

// Подменю «Файл → Экспорт»: второе подменю в «Файл» (первое — «Импорт»). Пункт OBJ — последний.
static UINT findObjCommand(HWND main) {
  HMENU bar = GetMenu(main); if (!bar) return 0;
  HMENU file = GetSubMenu(bar, 0); if (!file) return 0;
  SendMessageW(main, WM_INITMENUPOPUP, (WPARAM)file, 0);
  int subs = 0; HMENU exp = NULL; int pos = -1;
  for (int i = 0, n = GetMenuItemCount(file); i < n; i++) {
    HMENU s = GetSubMenu(file, i);
    if (s && ++subs == 2) { exp = s; pos = i; break; }
  }
  if (!exp) return 0;
  SendMessageW(main, WM_INITMENUPOPUP, (WPARAM)exp, pos);   // PRO100 заполняет «Экспорт» при открытии
  for (int i = GetMenuItemCount(exp) - 1; i >= 0; i--) {
    UINT id = GetMenuItemID(exp, i);
    if (id != (UINT)-1 && id != 0) return id;
  }
  return 0;
}

static void startExport(void) {
  HWND main = mainWindow();
  if (!main) return;
  if (InterlockedExchange(&g_busy, 1)) { msg(L"Выгрузка уже идёт — дождитесь окончания.", MB_ICONINFORMATION); return; }

  Job *j = (Job *)HeapAlloc(GetProcessHeap(), HEAP_ZERO_MEMORY, sizeof(Job));
  // Имя проекта из заголовка «PRO100 - C:\...\Кухня.sto».
  wchar_t title[512], name[200] = L"Проект PRO100";
  GetWindowTextW(main, title, 512);
  wchar_t *dash = wcsstr(title, L" - ");
  if (dash) {
    wchar_t *base = wcsrchr(dash, L'\\'); base = base ? base + 1 : dash + 3;
    wchar_t *ext = wcsrchr(base, L'.'); if (ext && !_wcsicmp(ext, L".sto")) *ext = 0;
    if (*base) wcsncpy(name, base, 199);
  }
  for (wchar_t *c = name; *c; c++) if (wcschr(L"<>:\"/\\|?*", *c)) *c = L'_';
  // убираем точки и пробелы в конце (Windows их не любит)
  for (size_t L = wcslen(name); L && (name[L - 1] == L'.' || name[L - 1] == L' '); ) name[--L] = 0;
  if (!name[0]) wcscpy(name, L"Проект PRO100");

  wchar_t root[MAX_PATH]; DWORD rl = GetEnvironmentVariableW(L"LOCALAPPDATA", root, MAX_PATH);
  if (!rl || rl > 100 || rl + 2 * wcslen(name) > 220) {   // нет папки или путь не влезет в MAX_PATH (ниже папка чистится!)
    HeapFree(GetProcessHeap(), 0, j); InterlockedExchange(&g_busy, 0);
    msg(L"Слишком длинное имя проекта — сохраните проект под коротким именем и повторите.", MB_ICONWARNING); return;
  }
  wcscat(root, L"\\PROFI3D"); CreateDirectoryW(root, NULL);
  wcscat(root, L"\\PRO100"); CreateDirectoryW(root, NULL);
  deleteTree(root);                                     // прошлые выгрузки не копим
  _snwprintf(j->dir, MAX_PATH, L"%s\\%s", root, name); CreateDirectoryW(j->dir, NULL);
  _snwprintf(j->obj, MAX_PATH, L"%s\\%s.obj", j->dir, name);
  _snwprintf(j->mtl, MAX_PATH, L"%s\\%s.mtl", j->dir, name);

  j->objCmd = findObjCommand(main);
  logf(L"команда OBJ = %u", j->objCmd);
  if (!j->objCmd) {
    HeapFree(GetProcessHeap(), 0, j); InterlockedExchange(&g_busy, 0);
    msg(L"Не нашёл пункт «Файл → Экспорт → OBJ…».\n\nВыгрузите вручную и запустите помощник PROFI3D.", MB_ICONWARNING);
    return;
  }
  EnumWindows(collectVisible, (LPARAM)&j->before);
  HANDLE th = CreateThread(NULL, 0, exportThread, j, 0, NULL);
  if (th) CloseHandle(th);
  PostMessageW(main, WM_COMMAND, MAKEWPARAM(j->objCmd, 0), 0);
}

// ---------------------------------------------------------------- кнопка в строке меню
static int hasOurItem(HMENU bar) {
  for (int i = 0, n = GetMenuItemCount(bar); i < n; i++) if (GetMenuItemID(bar, i) == CMD_PROFI3D) return 1;
  return 0;
}
static void ensureMenu(void) {
  HWND main = mainWindow(); if (!main) return;
  HMENU bar = GetMenu(main);
  if (!bar || hasOurItem(bar)) return;
  if (AppendMenuW(bar, MF_STRING, CMD_PROFI3D, MENU_TEXT)) { DrawMenuBar(main); logf(L"кнопка добавлена в меню"); }
}

static void onCommand(void) { startExport(); }

static LRESULT CALLBACK getMsgHook(int code, WPARAM wp, LPARAM lp) {
  if (code == HC_ACTION && wp == PM_REMOVE) {
    MSG *m = (MSG *)lp;
    if (m->message == WM_COMMAND && LOWORD(m->wParam) == CMD_PROFI3D && HIWORD(m->wParam) == 0) {
      m->message = WM_NULL; onCommand();
    }
  }
  return CallNextHookEx(g_hookMsg, code, wp, lp);
}
static LRESULT CALLBACK callWndHook(int code, WPARAM wp, LPARAM lp) {
  if (code == HC_ACTION) {
    CWPSTRUCT *c = (CWPSTRUCT *)lp;
    if (c->message == WM_COMMAND && LOWORD(c->wParam) == CMD_PROFI3D && HIWORD(c->wParam) == 0 && c->hwnd == g_main) {
      c->message = WM_NULL; PostMessageW(g_main, WM_COMMAND, MAKEWPARAM(CMD_PROFI3D, 0), 0);   // выполним из очереди
    }
  }
  return CallNextHookEx(g_hookCall, code, wp, lp);
}

// Поток-сторож: ждёт главное окно, ставит перехват команд на его поток и возвращает кнопку,
// если PRO100 пересоберёт меню.
static DWORD WINAPI watchThread(LPVOID p) {
  (void)p;
  for (;;) {
    HWND main = mainWindow();
    if (main) {
      if (!g_hookMsg) {
        g_hookMsg = SetWindowsHookExW(WH_GETMESSAGE, getMsgHook, g_self, g_uiThread);
        g_hookCall = SetWindowsHookExW(WH_CALLWNDPROC, callWndHook, g_self, g_uiThread);
        logf(L"перехват команд: %p %p", g_hookMsg, g_hookCall);
      }
      ensureMenu();
    } else if (g_main) break;   // окно было и закрылось — PRO100 завершается
    Sleep(1000);
  }
  return 0;
}
static void startWatch(void) {
  if (InterlockedExchange(&g_watch, 1)) return;
  HANDLE h = CreateThread(NULL, 0, watchThread, NULL, 0, NULL);
  if (h) CloseHandle(h);
}

// ---------------------------------------------------------------- COM-объект плагина
typedef struct Plugin Plugin;
typedef struct { void *fn[6]; } VT;
struct Plugin { VT *vt; LONG ref; };   // один объект на все интерфейсы (у всех IUnknown + методы IPlugin в начале)

static HRESULT STDMETHODCALLTYPE P_QI(Plugin *s, REFIID r, void **out) {
  if (IsEqualGUID(r, &IID_IUnknown_) || IsEqualGUID(r, &IID_IPlugin) || IsEqualGUID(r, &IID_IExportPlugin) ||
      IsEqualGUID(r, &IID_IInitPlugin) || IsEqualGUID(r, &IID_IDonePlugin)) {
    *out = s; InterlockedIncrement(&s->ref); return S_OK;
  }
  *out = NULL; return E_NOINTERFACE;
}
static ULONG STDMETHODCALLTYPE P_AddRef(Plugin *s) { return InterlockedIncrement(&s->ref); }
static ULONG STDMETHODCALLTYPE P_Release(Plugin *s) { return InterlockedDecrement(&s->ref); }   // объект статический
static HRESULT STDMETHODCALLTYPE P_GetName(Plugin *s, BSTR *out) { (void)s; *out = SysAllocString(L"PROFI3DExport"); return S_OK; }
// 4-й метод: у IExportPlugin — подпись пункта меню; у IInitPlugin — init(app); у IDonePlugin — done().
// Различить их по вызову нельзя, поэтому у каждого интерфейса своя таблица.
static HRESULT STDMETHODCALLTYPE P_Caption(Plugin *s, BSTR *out) { (void)s; *out = SysAllocString(L"PROFI3D \x2014 выгрузить на сайт"); startWatch(); return S_OK; }
static HRESULT STDMETHODCALLTYPE P_Export(Plugin *s, void *arg) {
  (void)s; (void)arg; logf(L"Экспорт → PROFI3D");
  HWND m = mainWindow();
  // Подменю «Экспорт» сейчас выполняет наш пункт — пересобирать его нельзя, выполняем из очереди.
  if (m) PostMessageW(m, WM_COMMAND, MAKEWPARAM(CMD_PROFI3D, 0), 0);
  return S_OK;
}
static HRESULT STDMETHODCALLTYPE P_Init(Plugin *s, void *app) { (void)s; (void)app; logf(L"init"); startWatch(); return S_OK; }
static HRESULT STDMETHODCALLTYPE P_Done(Plugin *s) { (void)s; logf(L"done"); return S_OK; }

static VT vtExport = {{P_QI, P_AddRef, P_Release, P_GetName, P_Caption, P_Export}};
static VT vtInit = {{P_QI, P_AddRef, P_Release, P_GetName, P_Init, NULL}};
static VT vtDone = {{P_QI, P_AddRef, P_Release, P_GetName, P_Done, NULL}};
static Plugin gExport = {&vtExport, 1}, gInit = {&vtInit, 1}, gDone = {&vtDone, 1};

static HRESULT STDMETHODCALLTYPE M_QI(Plugin *s, REFIID r, void **out) {
  Plugin *p = NULL;
  if (IsEqualGUID(r, &IID_IUnknown_) || IsEqualGUID(r, &IID_IPlugin) || IsEqualGUID(r, &IID_IExportPlugin)) p = &gExport;
  else if (IsEqualGUID(r, &IID_IInitPlugin)) p = &gInit;
  else if (IsEqualGUID(r, &IID_IDonePlugin)) p = &gDone;
  (void)s;
  if (!p) { *out = NULL; return E_NOINTERFACE; }
  InterlockedIncrement(&p->ref); *out = p; return S_OK;
}

__declspec(dllexport) void CreateObject(void **result) {
  // Все три объекта отвечают на QueryInterface одинаково (M_QI) — как одна COM-сущность.
  vtExport.fn[0] = vtInit.fn[0] = vtDone.fn[0] = (void *)M_QI;
  InterlockedIncrement(&gExport.ref);
  *result = &gExport;
  logf(L"CreateObject");
  startWatch();
}

BOOL WINAPI DllMain(HINSTANCE h, DWORD reason, LPVOID r) {
  (void)r;
  if (reason == DLL_PROCESS_ATTACH) {
    g_self = h; DisableThreadLibraryCalls(h);
    wchar_t d[MAX_PATH]; if (GetEnvironmentVariableW(L"LOCALAPPDATA", d, MAX_PATH)) {
      wcscat(d, L"\\PROFI3D"); CreateDirectoryW(d, NULL);
      _snwprintf(g_log, MAX_PATH, L"%s\\pro100-plugin.log", d);
    }
  }
  return TRUE;
}
