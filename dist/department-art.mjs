// The adjacent department name is the accessible label. All artwork is local.
const cream='#fffefa', pine='#194d39', leaf='#68ae3c', gold='#f4bc52', blue='#2666ba', sky='#8cd8ee', red='#ec4345';
const shape=(fill,d)=>`<path fill="${fill}" d="${d}"/>`;
const line=(stroke,width,d)=>`<path fill="none" stroke="${stroke}" stroke-width="${width}" d="${d}"/>`;
const oval=(fill,x,y,rx,ry=rx)=>`<ellipse fill="${fill}" cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/>`;
const group=(transform,...pieces)=>`<g transform="${transform}">${pieces.join('')}</g>`;
const berry=(x,y)=>group(`translate(${x} ${y})`,
  oval('#303b85',0,0,10), oval('#5065bf',-1,-2,8),
  shape('#273071','M-4-3l2-2 2 1 3-1-1 3 2 2-4 1-2-2-2 1z'),
  line('#acb5ee',2,'M-7-3l1-2'));
const egg=(x,y,r,base,light)=>group(`translate(${x} ${y}) rotate(${r})`,
  shape(base,'M0-21C-9-21-16-5-16 4A16 16 0 0 0 16 4C16-5 9-21 0-21Z'),
  shape(light,'M0-21C-9-21-16-6-16 4Q-14 15-5 15C11 15 14-16 0-21Z'),
  line(cream,3,'M-9-3q1-5 4-8'));
const loaf=(x,y,r)=>group(`translate(${x} ${y}) rotate(${r})`,
  shape('#b65220','M0 1C12 1 12 13 12 35S9 71 0 71-12 59-12 35-9 1 0 1Z'),
  shape('#e79432','M0 1C9 1 9 19 8 38S2 67-2 68C-12 66-13 44-12 27S-8 1 0 1Z'),
  shape('#ffe19a','M-11 19Q-7 8 5 12Q2 16-11 19M-12 34Q-8 23 6 26Q1 32-12 34M-12 49Q-7 39 5 41Q0 47-12 49'));
const paw=(color)=>[oval(color,0,5,7,5),oval(color,-8,-2,2.6,3.5),oval(color,-2,-6,2.6,3.5),oval(color,5,-5,2.6,3.5),oval(color,9,1,2,3)].join('');
const illustrations={
  dairy:[
    group('rotate(-7 36 38)',
      shape('#4087c9','M15 21l10-12V4h29v6l8 11v43H15Z'),
      shape(cream,'M15 21h31v43H15Z'),
      shape('#a9d6ed','M46 21l8-11 8 11v43H46Z'),
      shape(sky,'M15 21l10-12h29l-8 12Z'),
      shape(blue,'M15 47q8-6 16 0t15 0v17H15Z'),
      shape('#224d98','M46 47l16-5v22H46Z'),
      shape(blue,'M30 25c-2 4-7 8-7 12a7 7 0 0 0 14 0c0-4-5-9-7-12Z'),
      line('#bce9fa',2,'M27 36v2')),
    shape('#468bb7','M52 31h34l-4 32q-12 7-26 0Z'),
    oval('#ceeff7',69,31,17,4),
    shape('#b0e6f4','M54 32q15 5 30 0l-4 29q-11 6-22 0Z'),
    shape(cream,'M55 39q13-4 28 0l-3 21q-10 5-22 0Z'),
    line('#b2dbef',2,'M78 44l-1 12')
  ],
  eggs:[
    egg(31,35,-21,'#b75a31','#db8951'),
    egg(58,27,11,'#cd7440','#f3b974'),
    group('rotate(-24 65 51)',
      oval('#d8c7a7',65,52,25,17),oval(cream,65,49,25,16),
      oval('#e38313',65,49,12,10),oval('#ffbb14',64,47,11,8),
      line('#fff09a',2.8,'M58 46q2-3 5-3')),
    oval('#b35a31',26,45,1.6),oval('#b35a31',32,42,1),oval('#b35a31',33,47,1.5)
  ],
  vegetables:[
    group('rotate(32 60 38)',
      shape(pine,'M56 28Q28 0 51 9L60 21Q55-9 66 0Q73 5 65 21Q91-4 80 16L64 29Z'),
      shape(leaf,'M59 25Q34 7 51 7L60 20Q58 1 64 5Q70 10 59 25'),
      shape('#d9531e','M47 28Q45 17 60 18T73 28Q70 48 61 71Q58 75 55 65Z'),
      shape('#ff9129','M47 28Q45 17 60 18T68 27L58 70Q54 64 47 28'),
      line('#ffbd58',3,'M52 28l3 12'),line('#d9531e',2,'M67 33h-5m-8 14h4m6 8h-4')),
    oval('#b62f32',31,48,23,20),oval('#f14731',29,45,21,18),
    shape('#267338','M32 30q-8-9-18-1l11 2-9 7 13-4 5 8 1-8 14 3-9-7 5-5Z'),
    line(pine,3.7,'M32 32q-5-9 0-15'),line('#ff9c7c',3,'M15 47l2-4')
  ],
  fruit:[
    shape('#b51943','M13 23Q22 10 43 18T56 50Q40 74 32 65T12 38Q10 30 13 23Z'),
    shape(red,'M13 23Q22 10 40 18T50 47Q36 70 31 63Q5 40 13 23Z'),
    shape('#368940','M32 21Q21 9 9 13l10 8-8 8 16-4 3 10 7-10 15 4-9-10 10-6Q42 9 32 21'),
    shape(leaf,'M31 22Q18 2 25 3Q36 4 31 22M34 21Q31 8 42 7L39 17Z'),
    line('#ffdf98',2.6,'M20 34l1 2m6 8 1 2m8-10v2m0 14 1 2m6-23v2'),
    berry(67,36),berry(54,50),berry(78,53),berry(63,61),
    shape('#499740','M64 26Q66 4 88 10Q85 26 64 26'),line('#256633',1.8,'M64 26l14-10')
  ],
  cheese:[
    shape('#bf6419','M8 39L61 8Q81 12 92 31V57L38 68 8 59Z'),
    shape('#ffca48','M8 38L61 8Q81 12 92 30L39 44Z'),
    shape('#f29a21','M39 44L92 30V54L39 66Z'),
    shape('#ffe188','M8 38L39 44V66L8 57Z'),
    oval('#d48621',55,22,8,4),oval('#df8e24',37,33,5,3),oval('#d5851b',73,28,4,2),
    oval('#c95717',56,51,6,7),oval('#c95717',75,42,4,5),oval('#e8ac32',22,50,4,4),
    line('#fff3aa',2,'M45 41l40-10')
  ],
  bakery:[
    loaf(35,3,-24),group('translate(0 3) scale(1 .91)',loaf(63,5,4)),
    group('rotate(-9 30 50)',
      shape('#993c1e','M10 60Q9 27 37 32Q58 32 63 62Q54 71 42 60Q24 71 10 60Z'),
      shape('#dc7422','M10 58Q9 28 37 32Q58 32 63 61Q50 55 42 58Q36 64 25 58L11 62Z'),
      shape(gold,'M10 57Q11 40 20 40L25 57ZM22 36Q34 28 44 35L40 55Q34 57 29 55ZM47 38Q58 41 60 57L45 53Z'),
      line('#ffdf94',3,'M29 38l8-1'))
  ],
  meat:[
    group('rotate(-22 51 40)',
      shape('#983440','M11 36C12 13 44 3 69 12S100 50 76 58Q57 63 35 60Q8 60 11 36Z'),
      shape('#f39887','M11 33C12 10 44 1 70 10S99 46 76 53Q57 57 35 55Q8 55 11 33Z'),
      shape('#d8374a','M17 32C21 14 46 6 68 15S91 44 71 48H33Q15 48 17 32Z'),
      line('#fff0ce',3,'M45 12Q36 27 49 34T48 52M43 28L28 26M66 45L55 37'),
      oval('#fff2ca',66,30,10,8),oval('#ca7460',66,30,5,4)),
    line(pine,3,'M63 65L91 43m-10 8 1-10m0 10 10-1m-18 8 1-12m0 12 11 1m-19 4 2-11m-2 11 12 2')
  ],
  frozen:[
    group('rotate(9 56 37)',
      shape('#85c8ec','M26 8H82L79 17L84 54L80 66H24L28 54L24 17Z'),
      shape('#3484ce','M25 15H79L84 54L80 60H25L28 54Z'),
      shape('#2463ab','M30 58Q66 54 75 17L84 54L80 60H25Z'),
      ...[0,60,120].map(a=>group(`rotate(${a} 53 37)`,line(cream,3,'M53 20v34m-5-30 5 5 5-5m-10 26 5-5 5 5')))),
    shape('#c1effa','M10 45l14-5 9 6v16l-14 5-9-6Z'),shape('#5bb8de','M19 51l14-5v16l-14 5Z'),shape(cream,'M10 45l14-5 9 6-14 5Z')
  ],
  pantry:[
    group('rotate(-7 30 39)',
      shape('#296c43','M22 8H39V22Q49 28 49 36V63Q40 69 13 63V36Q13 27 22 22Z'),
      shape(pine,'M36 19l3 3Q49 27 49 36V63L41 65V33Z'),
      shape(gold,'M21 5H40V14H21Z'),
      shape('#ffe6a0','M13 34H48V56H13Z'),
      shape('#61872c','M31 43Q22 33 18 40Q23 45 31 43M31 44Q33 34 41 38Q40 46 31 44'),
      oval(pine,28,49,4,5),oval('#84aa29',35,48,4,5)),
    shape('#ba4231','M48 26H84V63Q66 71 48 63Z'),shape('#ef6037','M48 29H77V65L48 63Z'),
    oval('#aeaf96',66,26,18,4),oval('#ece0bc',66,25,16,2.4),
    line('#d3ceab',3,'M48 62Q66 67 84 62'),
    oval('#ffcb50',66,46,12),oval(red,66,47,8),
    shape(pine,'M66 43l-7-4 6 1 2-5 1 6 5-1Z')
  ],
  drinks:[
    group('rotate(8 62 36)',
      shape('#d96516','M52 6H72V19Q84 25 84 36V61Q82 68 62 68T40 61V36Q40 25 52 19Z'),
      shape('#ffa91e','M52 11H72V19Q77 28 77 36V60Q68 68 40 61V36Q40 25 52 19Z'),
      shape(leaf,'M50 4H74V13H50Z'),shape('#ffe587','M40 33H83V54H40Z'),
      oval('#ff8820',61,44,9),shape(pine,'M61 37Q62 28 72 32Q70 38 61 37'),line('#ffe18b',3,'M48 28l4-5')),
    line('#ec6058',3.5,'M30 42L24 21L12 18'),
    shape('#b4ddef','M12 32H47L43 67H17Z'),
    shape('#ff8724','M15 38H44L41 64H19Z'),shape(gold,'M15 38H38L36 64H19Z'),
    line(cream,2,'M21 41l2 17')
  ],
  snacks:[
    group('rotate(-10 38 36)',
      shape('#b42747','M14 9H64L60 19Q53 37 61 54L64 66H14L18 54Q25 37 17 19Z'),
      shape(red,'M14 9H57L54 19Q61 56 36 65H14L18 54Q25 37 17 19Z'),
      line('#f38458',3,'M17 15H60M17 60H38'),
      shape('#ffdb60','M22 38L28 32V22L37 25L46 20L49 30L56 35L49 42L47 49L38 46L28 50L29 40Z'),
      oval('#fa9420',39,35,9)),
    group('rotate(19 65 54)',
      oval('#a44a23',67,53,19,17),oval('#eda349',66,50,19,17),
      shape('#743a2e','M52 47l5-2 2 4-5 2Zm9-9 6-2 1 5-6 1Zm9 8 5-3 4 5-5 2Zm-8 7 5-2 2 5-6 2Zm11 5 4-3 2 3-4 3Z'))
  ],
  cleaning:[
    group('rotate(8 60 37)',
      line(pine,4,'M46 18l-7 14'),
      shape('#217fa3','M29 7H55Q76 7 71 17L65 23H50V16H29Z'),
      shape(leaf,'M27 7H36V17H27Z'),
      shape('#2fabb0','M50 19H66Q77 21 71 29Q63 38 78 47Q88 56 82 66H31Q28 48 41 40Q55 33 50 19Z'),
      shape('#72d5c9','M50 24Q54 36 41 40T31 65H66Q76 50 59 45Q49 38 60 24Z'),
      shape(pine,'M49 18H69V25H49Z'),shape(cream,'M56 37Q56 48 65 49Q56 50 56 60Q55 50 46 49Q55 48 56 37')),
    group('rotate(-9 30 58)',shape('#267056','M9 49H47V67H9Z'),shape('#ffd24c','M9 48H47V62H9Z'),
      oval('#e69828',17,53,2),oval('#e69828',24,58,2.5),oval('#e69828',39,53,2.8)),
    oval('#faffff',17,32,7),oval('#faffff',27,25,3)
  ],
  care:[
    shape('#a64969','M30 9H56V14H43V24H36V14H30Z'),shape('#a64969','M29 17H49V25H29Z'),
    shape('#e3799c','M28 23H50Q61 23 61 36V65H17V36Q17 23 28 23Z'),
    shape('#ffb1ac','M28 23H44Q51 32 50 44V65H17V36Q17 23 28 23'),
    shape('#fff0d8','M39 31C38 37 29 43 29 49A10 10 0 0 0 49 49C49 43 40 36 39 31Z'),
    group('rotate(11 69 43)',shape('#7250ae','M52 14H85L80 57H58Z'),
      shape('#aa8de3','M52 14H80L73 57H58Z'),shape('#543885','M58 55H80V67H58Z'),
      line('#e7c9fc',2,'M56 19H82'),shape(cream,'M69 24Q69 33 77 35Q70 35 69 45Q68 35 61 35Q68 34 69 24'))
  ],
  baby:[
    group('rotate(-16 40 37)',
      shape('#f59766','M28 22Q29 16 34 15V11C34 1 46 1 46 11V15Q52 17 52 22Z'),
      shape('#70b8cb','M24 23H56V32Q62 40 57 49L58 60Q56 70 40 70T22 60L23 49Q18 40 24 32Z'),
      shape('#e5f9fa','M28 29H52Q60 37 53 48L54 59Q54 66 40 66T26 59L27 48Q20 39 28 29'),
      shape('#ffebbc','M25 42Q40 38 55 42L53 48 54 59Q54 66 40 66T26 59L27 48Z'),
      shape('#f37a51','M22 21H58V31H22Z'),line('#2597ad',2.6,'M43 36h8m-5 7h5m-8 7h8m-5 7h5')),
    oval('#e49b63',75,36,9),oval('#268f90',72,45,17,12),oval('#69cfbc',72,42,17,10),
    line('#ee7449',6,'M70 43C52 42 56 68 71 67C85 66 87 43 70 43'),oval('#ffb55b',70,43,7)
  ],
  pets:[
    group('rotate(6 58 36)',shape('#214c8f','M36 7H82L79 16L84 57L82 64H32L37 16Z'),
      shape(blue,'M36 7H77L72 16Q79 44 66 63H32L37 16Z'),
      line(sky,3,'M38 14H78'),group('translate(58 34) scale(1.45)',paw('#ffe3b2'))),
    shape('#a23428','M11 45H57L63 65Q36 72 6 65Z'),shape('#ec6143','M11 45H52L55 66H6Z'),
    oval('#902f2b',34,45,24,5),oval('#aa5a34',20,42,6),oval('#7b422d',28,39,7),
    oval('#aa5a34',39,40,7),oval('#713722',48,43,5),oval('#ce8350',32,44,6),
    line('#ff9970',3,'M11 47Q34 54 57 47'),group('translate(32 59) scale(.62)',paw(cream))
  ],
  electronics:[
    line(pine,7,'M20 45V35A30 30 0 0 1 80 35V45'),line(blue,9,'M26 18Q50 -4 74 18'),
    ...[0,1].map(side=>group(side?'translate(100 0) scale(-1 1)':'translate(0 0)',
      shape(blue,'M28 34Q9 31 10 49Q11 65 31 61Z'),
      shape(pine,'M24 34Q25 28 33 30L39 61Q34 69 29 64Z'),
      line(sky,3,'M16 48Q15 41 20 40'))),
    line(gold,4,'M44 43V51M50 37V57M56 43V51')
  ],
  fashion:[
    group('rotate(-8 50 38)',shape('#cc4a38','M38 9L22 14L6 32L22 45L28 39V65H72V39L78 45L94 32L78 14L62 9Z'),
      shape('#ff7650','M38 9L22 14L6 32L22 45L28 39V60H66V36L78 14L62 9Z'),
      shape(cream,'M37 9Q50 34 63 9Q50 13 37 9'),line(gold,4,'M37 10Q50 34 63 10'),
      shape(cream,'M48 31H62V42L55 46L48 42Z'),line(gold,3,'M48 33H62'))
  ],
  leisure:[
    group('rotate(9 64 42)',shape(blue,'M46 15H83L89 23V60H51L46 52Z'),shape(sky,'M46 15H83V52H46Z'),
      ...[[55,25],[74,25],[64,34],[55,43],[74,43]].map(([x,y])=>oval(blue,x,y,3.6))),
    group('rotate(-10 32 45)',shape(red,'M12 27H49L55 34V66H18L12 60Z'),shape(gold,'M12 27H49V60H12Z'),
      line(cream,4,'M21 52L30 34L39 52M25 45H35'))
  ],
  occasion:[
    shape('#ce4949','M25 30H78V66H25Z'),shape(red,'M25 36H67V66H25Z'),
    shape('#ff8066','M21 23H82V35H21Z'),shape(gold,'M45 23H56V66H45Z'),
    line(gold,6,'M51 23C18 22 26 -7 51 23C75 -8 83 22 51 23'),
    line(leaf,3,'M11 14L16 18M89 42L86 49'),oval(blue,84,9,3),oval(gold,12,51,4)
  ],
  smoking:[
    shape('#475769','M14 12H66V62Q66 66 62 66H18Q14 66 14 62Z'),
    shape('#7f91a1','M14 12L24 6H75L66 12Z'),
    shape('#273949','M66 12L75 6V58L66 66Z'),
    line(cream,2,'M15 25H65'),
    shape(cream,'M23 40H57V56H23Z'),
    line('#475769',2,'M29 45H51M29 51H44'),
    group('rotate(12 79 49)',shape('#ac7948','M76 23H85V66H76Z'),shape(cream,'M76 23H85V53H76Z'))
  ],
  other:[
    group('rotate(-17 34 32)',shape('#3b93be','M20 10H42V46H20Z'),shape(sky,'M20 10H42V17H20Z')),
    group('rotate(10 69 29)',shape('#f49034','M57 12H82V44H57Z'),shape('#f0c769','M57 12H82V20H57Z')),
    oval(red,47,27,13),shape(pine,'M46 17Q46 5 60 7Q57 17 46 17'),
    shape(pine,'M9 29H91L83 65Q50 70 17 65Z'),
    shape('#34825d','M9 29H78L71 67H17Z'),
    line('#54a879',7,'M9 30H91'),line(pine,6,'M28 31L44 8M72 31L56 8'),
    oval(gold,28,31,3),oval(gold,72,31,3),line('#ffedbd',4,'M36 48Q50 63 64 48')
  ]
};

export function departmentArt(id) {
  const pieces=Object.hasOwn(illustrations,id)?illustrations[id]:illustrations.other;
  return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 100 76" stroke-linecap="round" stroke-linejoin="round" stroke="none"><ellipse cx="50" cy="66" rx="40" ry="5" fill="#194d39" opacity=".13"/>${pieces.join('')}</svg>`;
}
