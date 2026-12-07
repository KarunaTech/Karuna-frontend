/* Original flat illustrations for the "health concern" cards (120×120, MediBook palette). */
(function () {
  'use strict';

  const N = '#00006e'; // navy outline
  const C = '#00c3f0'; // cyan
  const C3 = '#5bd6f5'; // light cyan
  const R = '#ff6b8f'; // soft raspberry
  const RS = '#ffc2d1'; // pink tint
  const S = '#f8c9a8'; // skin
  const L = '#b6c6ff'; // lavender blue
  const Y = '#ffc94d'; // warm yellow
  const line = `stroke="${N}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"`;

  const ART = {
    // Gynecology — calendar with a drop and a heart
    period: `
      <rect x="28" y="30" width="64" height="62" rx="9" fill="#fff" ${line}/>
      <path d="M28 39a9 9 0 0 1 9-9h46a9 9 0 0 1 9 9v7H28z" fill="${C3}" ${line}/>
      <line x1="44" y1="23" x2="44" y2="36" ${line}/><line x1="76" y1="23" x2="76" y2="36" ${line}/>
      ${[40, 52, 68, 80].map((x) => `<circle cx="${x}" cy="58" r="2.6" fill="#d6e2ff"/>`).join('')}
      ${[40, 80].map((x) => `<circle cx="${x}" cy="76" r="2.6" fill="#d6e2ff"/>`).join('')}
      <path d="M60 54c0 0-11 12-11 19a11 11 0 0 0 22 0c0-7-11-19-11-19z" fill="${R}" ${line}/>
      <path d="M95 70c-3-4-9-2-8 3 1 4 8 8 8 8s7-4 8-8c1-5-5-7-8-3z" fill="${R}"/>`,

    // Dermatology — face with spots and a sparkle
    skin: `
      <path d="M38 112c2-14 10-22 22-22s20 8 22 22z" fill="${C}"/>
      <rect x="53" y="80" width="14" height="14" rx="5" fill="${S}"/>
      <circle cx="60" cy="60" r="27" fill="${S}"/>
      <path d="M33 58c0-17 12-28 28-28 15 0 26 10 26 25-9-1-18-6-23-13-6 9-18 15-31 16z" fill="${N}"/>
      <circle cx="51" cy="63" r="2.6" fill="${N}"/><circle cx="70" cy="63" r="2.6" fill="${N}"/>
      <path d="M53 74q7 6 14 0" fill="none" ${line}/>
      <circle cx="43" cy="71" r="2.4" fill="${R}"/><circle cx="47" cy="77" r="1.7" fill="${R}"/>
      <circle cx="77" cy="72" r="2.2" fill="${R}"/><circle cx="73" cy="78" r="1.5" fill="${R}"/>
      <path d="M96 26l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="${C}"/>`,

    // General medicine — thermometer and a germ
    fever: `
      <rect x="44" y="20" width="18" height="62" rx="9" fill="#fff" ${line}/>
      <rect x="50" y="42" width="6" height="44" rx="3" fill="${R}"/>
      <circle cx="53" cy="88" r="13" fill="${R}" ${line}/>
      <line x1="62" y1="32" x2="67" y2="32" ${line}/><line x1="62" y1="42" x2="67" y2="42" ${line}/><line x1="62" y1="52" x2="67" y2="52" ${line}/>
      <g transform="translate(88 44)">
        ${[0, 60, 120, 180, 240, 300].map((a) => `<g transform="rotate(${a})"><line x1="0" y1="-10" x2="0" y2="-16" ${line}/><circle cx="0" cy="-17" r="2.6" fill="${N}"/></g>`).join('')}
        <circle r="11" fill="${C3}" ${line}/>
        <circle cx="-3" cy="-2" r="2" fill="${N}"/><circle cx="4" cy="3" r="1.6" fill="${N}"/>
      </g>
      <path d="M26 62c0 0-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11z" fill="${C}"/>`,

    // Pediatrics — smiling baby
    child: `
      <path d="M30 112c0-20 13-30 30-30s30 10 30 30z" fill="${L}"/>
      <path d="M45 84q15 14 30 0l-3 12q-12 8-24 0z" fill="${C}"/>
      <circle cx="35" cy="58" r="6" fill="${S}"/><circle cx="85" cy="58" r="6" fill="${S}"/>
      <circle cx="60" cy="56" r="26" fill="${S}"/>
      <path d="M55 31q3-9 10-4" fill="none" ${line}/>
      <circle cx="51" cy="55" r="2.8" fill="${N}"/><circle cx="69" cy="55" r="2.8" fill="${N}"/>
      <circle cx="45" cy="64" r="4" fill="${R}" opacity=".35"/><circle cx="75" cy="64" r="4" fill="${R}" opacity=".35"/>
      <path d="M53 66q7 8 14 0z" fill="${R}" ${line}/>`,

    // Cardiology — heart with a pulse line
    heart: `
      <path d="M60 94C25 72 22 44 39 35c10-5 18 0 21 8 3-8 11-13 21-8 17 9 14 37-21 59z" fill="${R}" ${line}/>
      <polyline points="16,62 40,62 47,50 54,74 61,44 68,68 73,62 104,62" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="16,62 40,62 47,50 54,74 61,44 68,68 73,62 104,62" fill="none" ${line}/>
      <path d="M92 22v12M86 28h12" stroke="${C}" stroke-width="4" stroke-linecap="round"/>`,

    // Orthopedics — bone with a bandage
    bone: `
      <g transform="rotate(-35 60 60)">
        <circle cx="30" cy="51" r="10" fill="#fff" ${line}/><circle cx="30" cy="69" r="10" fill="#fff" ${line}/>
        <circle cx="90" cy="51" r="10" fill="#fff" ${line}/><circle cx="90" cy="69" r="10" fill="#fff" ${line}/>
        <rect x="30" y="51" width="60" height="18" fill="#fff" ${line}/>
        <rect x="27" y="52.5" width="66" height="15" fill="#fff"/>
        <rect x="51" y="45" width="18" height="30" rx="4" fill="${C3}" ${line}/>
        <circle cx="57" cy="55" r="1.4" fill="${N}"/><circle cx="63" cy="60" r="1.4" fill="${N}"/><circle cx="57" cy="65" r="1.4" fill="${N}"/>
      </g>
      <path d="M90 84l6 4M86 92l7 1M96 76l7-1" stroke="${R}" stroke-width="3" stroke-linecap="round"/>`,

    // ENT — ear with sound waves
    ent: `
      <path d="M56 30c18-9 38 3 36 23-1 11-9 15-13 22-4 6-2 15-11 17-9 2-15-4-13-11 1-5 6-6 6-12-1-5-9-7-9-15 0-9 5-17 4-24z" fill="${S}" ${line}/>
      <path d="M64 48c4-7 15-3 13 6-1 5-7 7-7 12" fill="none" ${line}/>
      <path d="M38 48q-6 12 0 24" fill="none" stroke="${C}" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M28 40q-12 20 0 40" fill="none" stroke="${C3}" stroke-width="3.5" stroke-linecap="round"/>`,

    // Neurology — brain with a lightning bolt
    neuro: `
      <path d="M40 74c-11 0-15-13-7-19-4-11 7-19 15-15 2-9 15-11 19-3 7-6 19-2 17 9 9 2 11 15 2 19 2 9-6 15-15 13-4 7-15 7-19 0-6 2-12-1-12-4z" fill="${RS}" ${line}/>
      <path d="M60 42v34" ${line}/>
      <path d="M44 56q6-5 11 1M66 52q6 5 12-1M46 68q5 3 9-1M66 66q5 4 10 0" fill="none" ${line}/>
      <path d="M56 80v12h8" fill="none" ${line}/>
      <polygon points="92,18 80,40 89,40 82,58 102,32 92,32 98,18" fill="${Y}" ${line}/>`,

    // Ophthalmology — open eye
    eye: `
      <path d="M16 62Q60 22 104 62Q60 102 16 62z" fill="#fff" ${line}/>
      <circle cx="60" cy="62" r="17" fill="${C}" ${line}/>
      <circle cx="60" cy="62" r="7.5" fill="${N}"/>
      <circle cx="65" cy="57" r="3.2" fill="#fff"/>
      <path d="M36 44l-5-8M60 36v-10M84 44l5-8" ${line}/>`,

    // How it works — a patient's journey: flowing ribbon, calendar, token, stethoscope (wide panel 600×460)
    journey: `
      <path class="ribbon" d="M-20 120 C 90 40, 200 210, 150 250 C 110 290, 60 230, 120 190 C 220 120, 330 330, 450 250 C 520 205, 560 120, 640 140" fill="none" stroke="${C}" stroke-width="22" stroke-linecap="round"/>
      <g transform="translate(330 70) rotate(6)">
        <rect width="190" height="180" rx="22" fill="#fff" stroke="${N}" stroke-width="4"/>
        <path d="M0 22a22 22 0 0 1 22-22h146a22 22 0 0 1 22 22v24H0z" fill="${N}"/>
        <line x1="48" y1="-12" x2="48" y2="16" stroke="${N}" stroke-width="7" stroke-linecap="round"/>
        <line x1="142" y1="-12" x2="142" y2="16" stroke="${N}" stroke-width="7" stroke-linecap="round"/>
        ${[0, 1, 2, 3].map((r) => [0, 1, 2, 3, 4].map((c) => `<rect x="${18 + c * 32}" y="${62 + r * 28}" width="24" height="18" rx="5" fill="${r === 2 && c === 3 ? '#3458d8' : '#e8f9fe'}"/>`).join('')).join('')}
        <path d="M120 127l4.5 4.5 8.5-9" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g transform="translate(70 285) rotate(-8)">
        <path d="M0 18a18 18 0 0 1 18-18h170a18 18 0 0 1 18 18v20a16 16 0 0 0 0 32v20a18 18 0 0 1-18 18H18A18 18 0 0 1 0 90V70a16 16 0 0 0 0-32z" fill="${L}" stroke="${N}" stroke-width="4"/>
        <line x1="140" y1="10" x2="140" y2="98" stroke="${N}" stroke-width="3" stroke-dasharray="6 7"/>
        <text x="22" y="44" font-family="Georgia, serif" font-size="15" fill="${N}" font-style="italic">Token</text>
        <text x="22" y="86" font-family="Georgia, serif" font-size="40" fill="${N}">#12</text>
        <circle cx="172" cy="54" r="14" fill="#fff" stroke="${N}" stroke-width="3"/>
        <path d="M165 54l5 5 9-10" fill="none" stroke="${N}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g fill="none" stroke="${N}" stroke-width="7" stroke-linecap="round">
        <path d="M352 300 v40 a40 40 0 0 0 80 0 v-40"/>
        <path d="M392 380 v20 a34 34 0 0 0 68 0 v-34"/>
      </g>
      <circle cx="460" cy="352" r="20" fill="${C3}" stroke="${N}" stroke-width="6"/>
      <circle cx="352" cy="296" r="7" fill="${N}"/><circle cx="432" cy="296" r="7" fill="${N}"/>
      <g fill="${R}"><rect x="520" y="300" width="14" height="44" rx="4"/><rect x="505" y="315" width="44" height="14" rx="4"/></g>
      <g fill="${Y}"><rect x="60" y="60" width="10" height="32" rx="3"/><rect x="49" y="71" width="32" height="10" rx="3"/></g>
      <circle cx="300" cy="40" r="8" fill="${L}"/><circle cx="560" cy="420" r="10" fill="${C3}"/><circle cx="40" cy="420" r="6" fill="${R}"/>`,
  };

  const BOX = { journey: '0 0 600 460' };
  window.Art = (name) =>
    `<svg viewBox="${BOX[name] || '0 0 120 120'}" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid ${name === 'journey' ? 'meet' : 'slice'}">${ART[name] || ''}</svg>`;
})();
