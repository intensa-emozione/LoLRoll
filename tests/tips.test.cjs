const test=require('node:test');
const assert=require('node:assert/strict');
test('Riot mechanics, Russian declension, duplicates and placeholders',async()=>{
  const {riotTips}=await import('../guide.js');
  const mechanic='Переключайтесь на пулемёт, если враг подошёл вплотную.';
  const counter='Спрячьтесь за миньоном до применения Очарования.';
  const c={spells:[{name:'Очарование'}],
    allytips:['Атакуйте ближайшую цель и добивайте миньонов.',mechanic,mechanic,'{{q}} замедляет врага после рывка.'],
    enemytips:['<b>'+counter+'</b>','Оставьте себе путь отхода и следите за картой.']};
  assert.deepEqual(riotTips(c,'allytips'),[mechanic]);
  assert.deepEqual(riotTips(c,'enemytips'),[counter]);
  assert.deepEqual(riotTips({...c,allytips:null},'allytips'),[]);
});
