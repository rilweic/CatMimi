# Cat Pet

为 macOS 与 Windows 桌面提供键鼠同步陪伴体验的轻量跨平台桌面宠物领域，管理多只猫咪的轮班展示、输入响应、隐私脱敏与防打扰交互。

## Language

### Roster & Rotation

**Cat**:
具有独立外观与动作表现的具名桌面陪伴角色，与 Cat Pack 一一对应。
_Avoid_: Pet, Mascot, Avatar, Skin

**Cat Pack**:
定义单只 Cat 全部视觉帧、布局元数据与可选特殊键动作覆写的自包含素材包。
_Avoid_: Skin, Theme, Asset folder

**Active Cat**:
当前正在桌面上值班展示的唯一一只 Cat。
_Avoid_: Current pet, Foreground cat

**Roster**:
参与桌面值班的有序 Cat 集合。
_Avoid_: Cat list, Catalog, Collection

**Shift**:
某一只 Cat 担任 Active Cat 的单个值班周期；仅在非 Sleeping 状态下累计活跃时长或敲击次数。
_Avoid_: Session, Turn, Rotation slot

**Shift Handoff**:
当 Shift 达标后，等待输入短暂间隙再平滑交棒给 Roster 中下一只 Cat 的换班时机。
_Avoid_: Rotation tick, Hard switch

### Behavior & Feedback

**Activity State**:
Active Cat 随用户近期输入活跃度演变的粗粒度生命周期阶段，包含 `Working`、`Idle`、`Sleeping`。
_Avoid_: Status, Mode, Mood

**Pose**:
Active Cat 响应当前键盘分区、鼠标轨迹或空闲信号所呈现的具体视觉姿态（如左爪、右爪、双爪、握鼠、打盹）。
_Avoid_: Frame, Sprite, Action

**Key Bubble**:
在键盘对应键位上方短暂弹出的按键提示，按当前可见模式展示被按下的键名或组合键。
_Avoid_: Keycap, Tooltip, OSD, Toast

**Secure Input Suppression**:
当系统处于密码或敏感输入上下文时，自动阻止真实按键字符显示在 Key Bubble 中，同时保留拍爪动画的隐私保护规则。
_Avoid_: Privacy filter, Password mode

**Impatient**:
在极短时间窗口内连续敲击过多按键时触发的焦躁反馈：尾巴有节奏地敲击键盘并换上不耐烦的表情；只是短时视觉表现，不改变 Activity State，也不计入 Shift。
_Avoid_: Angry, Stress, Rage

**Idle Micro-action**:
Idle 状态下周期性播放的自娱小动作（玩毛线球、伸懒腰、舔爪、打盹点头），仅影响视觉表现，不改变 Activity State。
_Avoid_: Random animation, Filler, Bonus pose

### Interaction

**Click-Through Mode**:
一种防打扰交互模式：所有鼠标点击直接穿透 Active Cat 到达底层窗口，仅保留系统托盘/菜单栏入口进行控制。
_Avoid_: Ghost mode, Lock mode, Passive mode

**Poke**:
在非 Click-Through Mode 下单击（非拖拽）Active Cat 触发的短暂轻互动反馈（各猫独有表情）；会唤醒 Sleeping 状态的猫，但不抢占前台应用焦点，也不计入 Shift。
_Avoid_: Tap, Click interaction

**Petting**:
在非 Click-Through Mode 下用光标在 Active Cat 头部或身上来回轻抚触发的持续安抚互动：猫咪闭眼享受、伴随轻柔呼噜震动与爱心飘浮并播放柔和呼噜声（可静音）；会唤醒 Sleeping 状态的猫，不抢占焦点，也不计入 Shift。
_Avoid_: Rubbing, Stroking, Hover mode
