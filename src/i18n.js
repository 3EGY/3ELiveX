// نصوص اللعبة بالعربي والإنجليزي. أي نص جديد يتضاف هنا بالمفتاح نفسه في اللغتين.
const DICT = {
  ar: {
    tagline: 'ساحة اختبار فيزيائية في متصفحك',
    play: 'ابدأ اللعب',
    resume: 'استكمل',
    reset: 'إعادة الساحة',
    language: 'اللغة',
    blood: 'الدم',
    bloodOff: 'بدون',
    bloodLow: 'خفيف',
    bloodFull: 'كامل',
    quality: 'الجودة',
    qLow: 'عادية',
    qHigh: 'عالية',
    count: 'عدد المانيكانات',
    sens: 'حساسية النظر',
    controls: 'طريقة التحكم',
    foot: '3ELiveX — النسخة 0.1 التجريبية',
    standing: 'واقفين:',
    slowmo: 'تصوير بطيء',
    fire: 'ضرب',
    grab: 'مسك',
    jump: 'قفز',
    swap: 'سلاح',
    slow: 'بطيء',
    hintPc: 'زر يسار: ضرب — زر يمين: مسك — F: مانيكان جديد — Q: بطيء — R: إعادة — Esc: القائمة',
    hintTouch: '',
    enterVR: '🥽 ادخل الواقع الافتراضي (VR)',
    vrNeedsHttps: 'علشان الـ VR يشتغل في النظارة افتح الرابط الآمن ده: {url} (لو ظهر تحذير اختار Advanced ثم Proceed)',
    vrFailed: 'معرفتش أدخل VR:',
    hintPad: 'RT: ضرب — LT: مسك — A: قفز — B: بطيء — X: إعادة — Y: سلاح — ↑ الأسهم: مانيكان جديد — Start: القائمة',
    padOn: '🎮 دراع التحكم متوصل — اضغط Start علشان تبدأ',
    weapons: { pistol: 'مسدس', rifle: 'رشاش', shotgun: 'خرطوش', hammer: 'مطرقة', grenade: 'قنبلة' },
    keys: [
      ['W A S D / الأسهم', 'الحركة'],
      ['Shift', 'الجري'],
      ['Space', 'القفز'],
      ['الماوس', 'النظر'],
      ['زر الماوس الأيسر', 'إطلاق النار أو الضرب'],
      ['زر الماوس الأيمن', 'مسك المانيكان أو الصناديق وسحبها'],
      ['زر يسار وأنت ماسك', 'رمي الحاجة اللي في إيدك'],
      ['عجلة الماوس', 'تغيير السلاح، أو تقريب وتبعيد الحاجة اللي ماسكها'],
      ['1 - 5', 'اختيار السلاح'],
      ['F', 'مانيكان جديد مكان ما بتبص'],
      ['Q', 'تصوير بطيء'],
      ['R', 'إعادة المانيكانات'],
      ['Esc', 'القائمة'],
    ],
    keysVR: [
      ['عصا الإيد الشمال', 'الحركة (اضغطها = جري)'],
      ['عصا الإيد اليمين', 'اللف'],
      ['زناد اليمين', 'ضرب'],
      ['القبضة (أي إيد) أو زناد الشمال', 'مسك — سيبها وإنت بتحرك إيدك علشان ترمي'],
      ['A', 'تغيير السلاح'],
      ['B', 'تصوير بطيء'],
      ['X', 'مانيكان جديد'],
      ['Y', 'إعادة الساحة'],
    ],
    keysTouch: [
      ['الدائرة الشمال', 'الحركة (للآخر = جري)'],
      ['اسحب على الشاشة', 'النظر'],
      ['ضرب', 'إطلاق النار أو الضرب'],
      ['مسك', 'مسك وسحب، واضغط ضرب وأنت ماسك للرمي'],
    ],
  },
  en: {
    tagline: 'A physics test arena in your browser',
    play: 'Play',
    resume: 'Resume',
    reset: 'Reset arena',
    language: 'Language',
    blood: 'Blood',
    bloodOff: 'Off',
    bloodLow: 'Light',
    bloodFull: 'Full',
    quality: 'Quality',
    qLow: 'Normal',
    qHigh: 'High',
    count: 'Mannequins',
    sens: 'Look sensitivity',
    controls: 'Controls',
    foot: '3ELiveX — preview build 0.1',
    standing: 'Standing:',
    slowmo: 'Slow motion',
    fire: 'Fire',
    grab: 'Grab',
    jump: 'Jump',
    swap: 'Weapon',
    slow: 'Slow',
    hintPc: 'LMB: fire — RMB: grab — F: spawn — Q: slow-mo — R: reset — Esc: menu',
    hintTouch: '',
    enterVR: '🥽 Enter VR',
    vrNeedsHttps: 'VR needs a secure link. Open: {url} (if a warning shows, choose Advanced, then Proceed)',
    vrFailed: 'Could not enter VR:',
    hintPad: 'RT: fire — LT: grab — A: jump — B: slow-mo — X: reset — Y: weapon — D-pad up: spawn — Start: menu',
    padOn: '🎮 Controller connected — press Start to play',
    weapons: { pistol: 'Pistol', rifle: 'Rifle', shotgun: 'Shotgun', hammer: 'Hammer', grenade: 'Grenade' },
    keys: [
      ['W A S D / arrows', 'Move'],
      ['Shift', 'Run'],
      ['Space', 'Jump'],
      ['Mouse', 'Look'],
      ['Left button', 'Fire or swing'],
      ['Right button', 'Grab and drag mannequins or crates'],
      ['Left button while holding', 'Throw what you hold'],
      ['Mouse wheel', 'Switch weapon, or push/pull what you hold'],
      ['1 - 5', 'Pick a weapon'],
      ['F', 'Spawn a mannequin where you look'],
      ['Q', 'Slow motion'],
      ['R', 'Reset mannequins'],
      ['Esc', 'Menu'],
    ],
    keysVR: [
      ['Left stick', 'Move (click = run)'],
      ['Right stick', 'Turn'],
      ['Right trigger', 'Fire'],
      ['Grip (either hand) or left trigger', 'Grab — let go while moving your hand to throw'],
      ['A', 'Switch weapon'],
      ['B', 'Slow motion'],
      ['X', 'Spawn a mannequin'],
      ['Y', 'Reset arena'],
    ],
    keysTouch: [
      ['Left circle', 'Move (push fully to run)'],
      ['Drag the screen', 'Look'],
      ['Fire', 'Fire or swing'],
      ['Grab', 'Grab and drag; tap Fire while holding to throw'],
    ],
  },
};

let lang = 'ar';

export function setLang(l) {
  lang = DICT[l] ? l : 'ar';
  const h = document.documentElement;
  h.lang = lang;
  h.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const v = DICT[lang][el.dataset.i18n];
    if (typeof v === 'string') el.textContent = v;
  });
}

export function t(key) {
  return DICT[lang][key];
}

export function getLang() {
  return lang;
}
