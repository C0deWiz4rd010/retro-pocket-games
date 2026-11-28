import { el } from '@utils/dom';
import { flushSettings, settings, updateSettings } from '@store/settings';
import { audio } from '@core/AudioManager';
import { haptics } from '@core/Haptics';
import { exportAll, importAll, resetProgress } from '@data/db';
import type { Action } from '@core/InputManager';
import { ensureLocale, t } from '@i18n/index';
import { openDialog } from '@ui/dialog';
import type { Settings } from '@data/schemas';

type Opt<T> = { value: T; label: string };

/** Build the Settings screen. Re-renders its rows in place when a value changes. */
export function renderSettings(): HTMLElement {
  const container = el('div', { class: 'scroll' });

  const rerender = (): void => container.replaceChildren(...rows(rerender));
  rerender();
  return container;
}

function rows(rerender: () => void): HTMLElement[] {
  const s = settings();
  const dataStatus = el('p', { class: 'data-status', role: 'status' });

  const seg = <T extends string>(current: T, opts: Opt<T>[], onPick: (v: T) => void): HTMLElement =>
    el(
      'div',
      { class: 'seg' },
      opts.map((o) =>
        el(
          'button',
          {
            class: o.value === current ? 'on' : '',
            'aria-pressed': String(o.value === current),
            onClick: () => {
              audio.sfx('blip');
              onPick(o.value);
              rerender();
            },
          },
          [o.label],
        ),
      ),
    );

  const toggle = (on: boolean, onToggle: (v: boolean) => void): HTMLElement =>
    el('button', {
      class: `switch${on ? ' on' : ''}`,
      role: 'switch',
      'aria-checked': String(on),
      onClick: () => {
        onToggle(!on);
        rerender();
      },
    });

  let rowId = 0;
  const row = (label: string, control: Node): HTMLElement => {
    // Name the control by its visible label so screen readers announce "Sound effects, switch".
    const id = `setting-label-${++rowId}`;
    const c = control as HTMLElement;
    const inner = c.matches?.('.switch, input') ? c : c.querySelector?.('.switch, input');
    if (inner) inner.setAttribute('aria-labelledby', id);
    else if (c.classList?.contains('seg')) {
      c.setAttribute('role', 'group');
      c.setAttribute('aria-labelledby', id);
    }
    return el('div', { class: 'setting' }, [el('span', { id }, [label]), c]);
  };

  const slider = (value: number, onChange: (v: number) => void): HTMLElement =>
    el('input', {
      class: 'slider',
      type: 'range',
      min: '0',
      max: '100',
      value: String(Math.round(value * 100)),
      onInput: (e: Event) => onChange(Number((e.target as HTMLInputElement).value) / 100),
    });

  const patchScreenFx = (p: Partial<Settings['screenFx']>) =>
    updateSettings({ screenFx: { ...s.screenFx, ...p } });
  const patchAudio = (p: Partial<Settings['audio']>) =>
    updateSettings({ audio: { ...s.audio, ...p } });
  const patchA11y = (p: Partial<Settings['a11y']>) => updateSettings({ a11y: { ...s.a11y, ...p } });
  const patchControls = (p: Partial<Settings['controls']>) =>
    updateSettings({ controls: { ...s.controls, ...p } });

  // Theme swatch preview — clickable color chips for an at-a-glance pick.
  const THEME_COLORS: Record<string, string[]> = {
    cyberpunk: ['#0a0a12', '#00f7ff', '#ff2e97'],
    gameboy: ['#0f380f', '#9bbc0f', '#8bac0f'],
    c64: ['#3e31a2', '#a8a0ff', '#7c70da'],
    amber: ['#1a1308', '#ffb000', '#ff7b00'],
  };
  const swatches = el(
    'div',
    { class: 'theme-swatches' },
    (['cyberpunk', 'gameboy', 'c64', 'amber'] as const).map((th) =>
      el(
        'button',
        {
          class: `theme-swatch${s.theme === th ? ' on' : ''}`,
          'aria-label': th,
          onClick: () => {
            audio.sfx('blip');
            updateSettings({ theme: th });
            rerender();
          },
        },
        THEME_COLORS[th]!.map((c) => el('span', { style: `background:${c}` })),
      ),
    ),
  );

  return [
    el('div', { class: 'section-title' }, [t('settings.appearance')]),
    row(
      t('settings.theme'),
      seg(
        s.theme,
        [
          { value: 'cyberpunk', label: 'Neon' },
          { value: 'gameboy', label: 'GB' },
          { value: 'c64', label: 'C64' },
          { value: 'amber', label: 'Amber' },
        ],
        (theme) => updateSettings({ theme }),
      ),
    ),
    swatches,
    row(
      t('settings.skin'),
      seg(
        s.skin,
        [
          { value: 'console', label: 'Console' },
          { value: 'launcher', label: 'Launcher' },
        ],
        (skin) => updateSettings({ skin }),
      ),
    ),
    ...(s.skin === 'console'
      ? [
          row(
            t('settings.shell'),
            seg(
              s.shell,
              [
                { value: 'brick', label: 'Brick' },
                { value: 'slim', label: 'Slim' },
                { value: 'wide', label: 'Wide' },
                { value: 'tv', label: 'TV' },
              ],
              (shell) => updateSettings({ shell }),
            ),
          ),
        ]
      : []),
    row(
      t('settings.fx'),
      seg(
        s.screenFx.mode,
        [
          { value: 'off', label: t('settings.off') },
          { value: 'css', label: 'CRT' },
          { value: 'full', label: t('settings.fxFull') },
        ],
        (mode) => patchScreenFx({ mode }),
      ),
    ),
    row(
      t('settings.crtIntensity'),
      slider(s.screenFx.intensity, (intensity) => patchScreenFx({ intensity })),
    ),
    row(
      t('settings.language'),
      seg(
        s.locale,
        [
          { value: 'en', label: 'EN' },
          { value: 'de', label: 'DE' },
        ],
        (locale) => {
          // load the dictionary first so the re-render already shows the new language
          void ensureLocale(locale).then(() => {
            updateSettings({ locale });
            rerender();
          });
        },
      ),
    ),

    el('div', { class: 'section-title' }, [t('settings.audio')]),
    row(
      t('settings.volume'),
      slider(s.audio.master, (master) => patchAudio({ master })),
    ),
    row(
      t('settings.sfx'),
      toggle(s.audio.sfx, (sfx) => patchAudio({ sfx })),
    ),
    row(
      t('settings.music'),
      toggle(s.audio.music, (music) => patchAudio({ music })),
    ),
    row(
      t('settings.muteOnBlur'),
      toggle(s.audio.muteOnBlur, (muteOnBlur) => patchAudio({ muteOnBlur })),
    ),

    el('div', { class: 'section-title' }, [t('settings.controls')]),
    row(
      t('settings.haptics'),
      el('div', { style: 'display:flex;gap:8px;align-items:center' }, [
        s.controls.haptics
          ? el(
              'button',
              {
                class: 'btn btn--ghost btn--sm',
                onClick: () => haptics.pattern([0, 20, 40, 30]),
              },
              [t('settings.test')],
            )
          : '',
        toggle(s.controls.haptics, (h) => patchControls({ haptics: h })),
      ]),
    ),
    row(
      t('settings.hand'),
      seg(
        s.controls.touchLayout,
        [
          { value: 'right', label: t('ctl.right') },
          { value: 'left', label: t('ctl.left') },
        ],
        (touchLayout) => patchControls({ touchLayout }),
      ),
    ),
    row(
      t('settings.touchOpacity'),
      slider((s.controls.touchOpacity - 0.3) / 0.7, (v) =>
        patchControls({ touchOpacity: Math.round((0.3 + v * 0.7) * 100) / 100 }),
      ),
    ),
    row(
      t('settings.touchSize'),
      seg(
        s.controls.touchScale <= 0.9 ? 'sm' : s.controls.touchScale >= 1.15 ? 'lg' : 'md',
        [
          { value: 'sm', label: 'S' },
          { value: 'md', label: 'M' },
          { value: 'lg', label: 'L' },
        ],
        (size) => patchControls({ touchScale: size === 'sm' ? 0.85 : size === 'lg' ? 1.2 : 1 }),
      ),
    ),

    el('div', { class: 'section-title' }, [t('settings.keyBindings')]),
    ...REBINDABLE.map(({ action, label: labelKey, def }) => {
      const label = t(labelKey);
      const code = s.keyBindings[action] ?? def;
      const btn = el(
        'button',
        {
          class: 'btn btn--ghost',
          style: 'min-width:74px',
          onClick: () => {
            btn.textContent = `· ${t('settings.pressKey')} ·`;
            const onKey = (e: KeyboardEvent): void => {
              e.preventDefault();
              window.removeEventListener('keydown', onKey, true);
              if (e.code !== 'Escape') {
                updateSettings({ keyBindings: { ...settings().keyBindings, [action]: e.code } });
              }
              rerender();
            };
            window.addEventListener('keydown', onKey, true);
          },
        },
        [codeLabel(code)],
      );
      return row(label, btn);
    }),
    el('div', { class: 'panel__row', style: 'padding:2px 0 6px' }, [
      el(
        'button',
        {
          class: 'btn btn--ghost btn--block',
          onClick: () => {
            updateSettings({ keyBindings: {} });
            rerender();
          },
        },
        [t('settings.resetKeys')],
      ),
    ]),

    el('div', { class: 'section-title' }, [t('settings.a11y')]),
    row(
      t('settings.reducedMotion'),
      toggle(s.a11y.reducedMotion, (reducedMotion) => patchA11y({ reducedMotion })),
    ),
    row(
      t('settings.highContrast'),
      toggle(s.a11y.highContrast, (highContrast) => patchA11y({ highContrast })),
    ),
    row(
      t('settings.colorblind'),
      seg(
        s.a11y.colorblind,
        [
          { value: 'off', label: t('settings.off') },
          { value: 'protan', label: 'Protan' },
          { value: 'deutan', label: 'Deutan' },
          { value: 'tritan', label: 'Tritan' },
        ],
        (colorblind) => patchA11y({ colorblind }),
      ),
    ),
    row(
      t('settings.largeTargets'),
      toggle(s.a11y.largeTargets, (largeTargets) => patchA11y({ largeTargets })),
    ),

    el('div', { class: 'section-title' }, [t('settings.data')]),
    el('div', { class: 'panel__row', style: 'padding:8px 0 8px' }, [
      el(
        'button',
        { class: 'btn btn--ghost btn--block', onClick: () => void doExport(dataStatus) },
        [`⬇ ${t('settings.export')}`],
      ),
      el('button', { class: 'btn btn--ghost btn--block', onClick: () => doImport(dataStatus) }, [
        `⬆ ${t('settings.import')}`,
      ]),
    ]),
    el('div', { class: 'panel__row', style: 'padding:0 0 20px' }, [
      el(
        'button',
        {
          class: 'btn btn--danger btn--block',
          onClick: () => confirmReset(),
        },
        [`⟲ ${t('settings.reset')}`],
      ),
    ]),
    dataStatus,
    el('div', { class: 'footnote' }, [
      `${t('settings.footer')} · v${import.meta.env.VITE_APP_VERSION ?? '0.0.0'}`,
    ]),
  ];
}

/** Rebindable gameplay actions and their default key codes (shown in the rebinding UI). */
const REBINDABLE: { action: Action; label: string; def: string }[] = [
  { action: 'up', label: 'key.up', def: 'ArrowUp' },
  { action: 'down', label: 'key.down', def: 'ArrowDown' },
  { action: 'left', label: 'key.left', def: 'ArrowLeft' },
  { action: 'right', label: 'key.right', def: 'ArrowRight' },
  { action: 'a', label: 'key.a', def: 'Space' },
  { action: 'b', label: 'key.b', def: 'KeyX' },
];

/** Friendly label for a KeyboardEvent.code (e.g. KeyZ → Z, ArrowUp → ↑). */
function codeLabel(code: string): string {
  const arrows: Record<string, string> = {
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
  };
  if (arrows[code]) return arrows[code]!;
  if (code === 'Space') return 'Space';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

async function doExport(status: HTMLElement): Promise<void> {
  status.textContent = '';
  try {
    await flushSettings();
    const data = await exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'retro-pocket-save.json';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = t('settings.exportDone');
  } catch {
    status.textContent = t('settings.exportFail');
  }
}

function doImport(status: HTMLElement): void {
  const input = el('input', {
    type: 'file',
    accept: '.json,application/json',
    'aria-label': t('settings.import'),
    hidden: true,
  });
  input.addEventListener('cancel', () => input.remove(), { once: true });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.remove();
    if (!file) return;
    status.textContent = '';
    try {
      const data: unknown = JSON.parse(await file.text());
      await flushSettings();
      await importAll(data);
      location.reload();
    } catch {
      status.textContent = t('settings.importFail');
    }
  });
  document.body.append(input);
  input.click();
}

/** Two-step confirmation overlay so progress can't be wiped by accident. */
function confirmReset(): void {
  const cancelBtn = el(
    'button',
    { class: 'btn btn--ghost btn--block', onClick: () => dlg.close() },
    [t('settings.cancel')],
  );
  const status = el('p', { class: 'data-status', role: 'status' });
  const panel = el('div', { class: 'panel' }, [
    el('div', { class: 'panel__title' }, [t('settings.reset')]),
    el('div', { style: 'font-size:15px' }, [t('settings.resetConfirm')]),
    el(
      'button',
      {
        class: 'btn btn--danger btn--block',
        onClick: (event: Event) => {
          const button = event.currentTarget as HTMLButtonElement;
          button.disabled = true;
          void resetProgress()
            .then(() => location.reload())
            .catch(() => {
              status.textContent = t('settings.resetFail');
              button.disabled = false;
            });
        },
      },
      [t('settings.resetYes')],
    ),
    cancelBtn,
    status,
  ]);
  const dlg = openDialog({
    parent: document.querySelector<HTMLElement>('.screen__view') ?? document.body,
    panel,
    initialFocus: cancelBtn, // default to the safe action
  });
}
