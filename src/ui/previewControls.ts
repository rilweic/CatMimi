import type {
  ActivityState,
  Cat,
  CatPackLoadWarning,
  KeyBubbleMode,
  ShiftPolicy,
} from '../domain/types';
import { DEFAULT_SCALE, SCALE_MAX, SCALE_MIN } from '../domain/limits';

export interface PreviewControllerCallbacks {
  onSelectCat: (catId: string) => void;
  onShiftPolicyChange: (policy: ShiftPolicy) => void;
  onTriggerHandoff: () => void;
  onKeyBubbleModeChange: (mode: KeyBubbleMode) => void;
  onPrivacyMuteChange: (muted: boolean) => void;
  onSimulatedSecureInputChange: (enabled: boolean) => void;
  onClickThroughChange: (enabled: boolean) => void;
  onScaleChange: (scale: number) => void;
  onOpacityChange: (opacity: number) => void;
  onPurrSoundChange: (enabled: boolean) => void;
  onForceSleep: () => void;
}

export interface PreviewStatusUpdate {
  activeCatId: string;
  activityState: ActivityState;
  pose: string;
  pendingHandoff: boolean;
  shiftProgressText: string;
  clickThrough: boolean;
  scale: number;
}

export class PreviewControls {
  private readonly root: HTMLElement;
  private statusBadge!: HTMLElement;
  private shiftBadge!: HTMLElement;
  private catButtons = new Map<string, HTMLButtonElement>();
  private clickThroughCheckbox!: HTMLInputElement;
  private scaleSlider!: HTMLInputElement;
  private scaleReadout!: HTMLSpanElement;

  constructor(
    root: HTMLElement,
    roster: readonly Cat[],
    warnings: readonly CatPackLoadWarning[],
    callbacks: PreviewControllerCallbacks,
  ) {
    this.root = root;
    this.root.hidden = false;
    this.render(roster, warnings, callbacks);
  }

  updateStatus(status: PreviewStatusUpdate): void {
    this.statusBadge.textContent = `${status.activityState.toUpperCase()} · ${status.pose}`;
    this.shiftBadge.textContent = status.pendingHandoff
      ? `${status.shiftProgressText}（等待停顿交棒...）`
      : status.shiftProgressText;

    for (const [id, btn] of this.catButtons.entries()) {
      btn.classList.toggle('is-active', id === status.activeCatId);
    }
    this.clickThroughCheckbox.checked = status.clickThrough;
    const pct = Math.round(status.scale * 100);
    if (document.activeElement !== this.scaleSlider) {
      this.scaleSlider.value = String(status.scale);
    }
    this.scaleReadout.textContent = `大小 ${pct}%`;
  }

  private render(
    roster: readonly Cat[],
    warnings: readonly CatPackLoadWarning[],
    cb: PreviewControllerCallbacks,
  ): void {
    this.root.innerHTML = '';

    const panel = document.createElement('div');
    panel.className = 'preview-panel';

    // Header row
    const header = document.createElement('div');
    header.className = 'preview-header';
    header.innerHTML = `
      <div class="preview-title">
        <strong>Cat Pet · 前端预览控制台</strong>
        <span class="preview-hint">敲键盘 / 晃鼠标 / 来回摸猫头听呼噜声 / 单击戳猫 / 按住拖动 / 右键切菜单</span>
      </div>
      <div class="preview-badges">
        <span class="badge" id="status-badge">IDLE</span>
        <span class="badge badge-soft" id="shift-badge">Shift</span>
      </div>
    `;
    panel.appendChild(header);
    this.statusBadge = header.querySelector('#status-badge')!;
    this.shiftBadge = header.querySelector('#shift-badge')!;

    if (warnings.length > 0) {
      const warnBox = document.createElement('div');
      warnBox.className = 'preview-warnings';
      warnBox.textContent = `已跳过 ${warnings.length} 个损坏猫包：${warnings
        .map((w) => `${w.packPath} (${w.reason})`)
        .join('；')}`;
      panel.appendChild(warnBox);
    }

    const grid = document.createElement('div');
    grid.className = 'preview-grid';

    // 1. Roster switcher
    const rosterGroup = this.makeGroup('值班猫 (Roster)');
    const catRow = document.createElement('div');
    catRow.className = 'btn-row';
    for (const cat of roster) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip-btn';
      btn.textContent = cat.name;
      btn.title = cat.manifest.description ?? cat.name;
      btn.addEventListener('click', () => cb.onSelectCat(cat.id));
      catRow.appendChild(btn);
      this.catButtons.set(cat.id, btn);
    }
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'chip-btn chip-outline';
    nextBtn.textContent = '交棒下一只 ↻';
    nextBtn.addEventListener('click', () => cb.onTriggerHandoff());
    catRow.appendChild(nextBtn);
    rosterGroup.appendChild(catRow);
    grid.appendChild(rosterGroup);

    // 2. Shift policy
    const shiftGroup = this.makeGroup('轮班策略 (Shift)');
    const shiftSelect = document.createElement('select');
    shiftSelect.className = 'control-select';
    shiftSelect.innerHTML = `
      <option value="keystrokes:15" selected>每 15 次敲击（预览快速体验）</option>
      <option value="keystrokes:500">每 500 次敲击</option>
      <option value="active:15">活跃 15 分钟</option>
      <option value="active:30">活跃 30 分钟</option>
      <option value="off">关闭自动轮班</option>
    `;
    shiftSelect.addEventListener('change', () => {
      const v = shiftSelect.value;
      if (v === 'off') cb.onShiftPolicyChange({ kind: 'off' });
      else if (v.startsWith('active:'))
        cb.onShiftPolicyChange({ kind: 'active_minutes', minutes: Number(v.split(':')[1]) });
      else if (v.startsWith('keystrokes:'))
        cb.onShiftPolicyChange({ kind: 'keystrokes', count: Number(v.split(':')[1]) });
    });
    shiftGroup.appendChild(shiftSelect);
    grid.appendChild(shiftGroup);

    // 3. Key Bubble mode
    const bubbleGroup = this.makeGroup('按键气泡 (Key Bubble)');
    const bubbleSelect = document.createElement('select');
    bubbleSelect.className = 'control-select';
    bubbleSelect.innerHTML = `
      <option value="all" selected>全键显示</option>
      <option value="shortcuts_only">仅组合键与功能键</option>
      <option value="off">关闭气泡</option>
    `;
    bubbleSelect.addEventListener('change', () => {
      cb.onKeyBubbleModeChange(bubbleSelect.value as KeyBubbleMode);
    });
    bubbleGroup.appendChild(bubbleSelect);
    grid.appendChild(bubbleGroup);

    // 4. Privacy & Secure Input Suppression test
    const privacyGroup = this.makeGroup('隐私脱敏测试 (Secure Input)');
    const privacyRow = document.createElement('div');
    privacyRow.className = 'inline-row';

    const muteLabel = this.makeCheckbox('隐私静音', (checked) =>
      cb.onPrivacyMuteChange(checked),
    );
    const secureLabel = this.makeCheckbox('模拟安全输入', (checked) =>
      cb.onSimulatedSecureInputChange(checked),
    );
    const pwdInput = document.createElement('input');
    pwdInput.type = 'password';
    pwdInput.className = 'pwd-test';
    pwdInput.placeholder = '在此输密码测自动屏蔽...';
    privacyRow.append(muteLabel.label, secureLabel.label, pwdInput);
    privacyGroup.appendChild(privacyRow);
    grid.appendChild(privacyGroup);

    // 5. Display & interaction
    const displayGroup = this.makeGroup('显示与交互');
    const displayRow = document.createElement('div');
    displayRow.className = 'inline-row';

    const ct = this.makeCheckbox('点击穿透', (checked) =>
      cb.onClickThroughChange(checked),
    );
    this.clickThroughCheckbox = ct.input;

    const purrToggle = this.makeCheckbox('抚摸呼噜声', (checked) =>
      cb.onPurrSoundChange(checked),
    );
    purrToggle.input.checked = true;

    const scaleWrap = document.createElement('label');
    scaleWrap.className = 'toggle-label';
    const scaleReadout = document.createElement('span');
    scaleReadout.textContent = `大小 ${DEFAULT_SCALE * 100}%`;
    const scaleSlider = document.createElement('input');
    scaleSlider.type = 'range';
    scaleSlider.min = String(SCALE_MIN);
    scaleSlider.max = String(SCALE_MAX);
    scaleSlider.step = '0.05';
    scaleSlider.value = String(DEFAULT_SCALE);
    scaleSlider.title = `整体缩放 (${SCALE_MIN * 100}% - ${SCALE_MAX * 100}%)`;
    scaleSlider.addEventListener('input', () => {
      const val = Number(scaleSlider.value);
      scaleReadout.textContent = `大小 ${Math.round(val * 100)}%`;
      cb.onScaleChange(val);
    });
    scaleWrap.append(scaleReadout, scaleSlider);
    this.scaleSlider = scaleSlider;
    this.scaleReadout = scaleReadout;

    const opacitySlider = document.createElement('input');
    opacitySlider.type = 'range';
    opacitySlider.min = '0.35';
    opacitySlider.max = '1';
    opacitySlider.step = '0.05';
    opacitySlider.value = '1';
    opacitySlider.title = '不透明度';
    opacitySlider.addEventListener('input', () =>
      cb.onOpacityChange(Number(opacitySlider.value)),
    );

    const sleepBtn = document.createElement('button');
    sleepBtn.type = 'button';
    sleepBtn.className = 'chip-btn chip-outline';
    sleepBtn.textContent = '模拟打盹 Zzz';
    sleepBtn.addEventListener('click', () => cb.onForceSleep());

    displayRow.append(ct.label, purrToggle.label, scaleWrap, opacitySlider, sleepBtn);
    displayGroup.appendChild(displayRow);
    grid.appendChild(displayGroup);

    panel.appendChild(grid);
    this.root.appendChild(panel);
  }

  private makeGroup(title: string): HTMLElement {
    const group = document.createElement('div');
    group.className = 'control-group';
    const heading = document.createElement('div');
    heading.className = 'group-label';
    heading.textContent = title;
    group.appendChild(heading);
    return group;
  }

  private makeCheckbox(
    text: string,
    onChange: (checked: boolean) => void,
  ): { label: HTMLLabelElement; input: HTMLInputElement } {
    const label = document.createElement('label');
    label.className = 'toggle-label';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => onChange(input.checked));
    const span = document.createElement('span');
    span.textContent = text;
    label.append(input, span);
    return { label, input };
  }
}
