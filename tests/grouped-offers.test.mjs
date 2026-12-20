import assert from 'node:assert/strict';
import test from 'node:test';
import {groupedOffers} from '../scripts/local-offers.mjs';
import {areaPrices} from '../dist/local-search.mjs';

const sid='a|1|1',second='b|1|1',date='2026-12-19',now=new Date('2026-12-20T09:00:00Z');
const branches=[sid,second].map(id=>({id,city:'חולון',address:'שנקר 25',status:'physical'}));
const view=index=>areaPrices({city:'חולון',physicalScope:'city'},branches,index,now).prices;

test('weekly groups validate one dated source while keeping distinct escaped item links',t=>{
  const codes=['0012345678','7290000066318','123&date=1990-01-01'];
  const original={sources:[],stores:{[sid]:codes.map(code=>[code,120,date,-1])}};
  const expected=view(original);
  const check=t.mock.method(URL,'canParse');
  const prices=view(groupedOffers(original));
  assert.deepEqual(prices,expected);
  assert.equal(check.mock.callCount(),1);
  for(const [code,[quote]] of prices){
    const params=new URL(quote.url).searchParams;
    assert.equal(params.get('item_code'),code);
    assert.deepEqual(params.getAll('date'),[date]);
  }
  const stale=groupedOffers(original);
  stale.stores[sid][0][0]='2026-01-01';
  assert.equal(view(stale).size,0);
});

test('grouped prices preserve sources, branch identity, mixed dates, leading zeros and weekly links',()=>{
  const original={sources:['https://a.example/','https://b.example/'],stores:{
    [sid]:[['012345',390,date,0],['12345',450,date,0],['other',140,date,1],['7290000066318',310,date,-1]],
    [second]:[['012345',520,date,1],['test',340,'2026-01-01',1],['stale',120,'2026-01-01',1]]
  }};
  const grouped=groupedOffers(original);
  assert.deepEqual(view(grouped),view(original));
  assert.equal(grouped.stores[sid].length,3);
  assert.equal(view(grouped).get('012345').length,2);
  assert.equal(view(grouped).has('stale'),false);
});

test('corrupt groups cannot shift a price onto another product or use an invalid source',()=>{
  const index={codes:['a','b'],sources:['https://example.org','http://invalid'],stores:{[sid]:[
    [date,0,[0,1],[199]],[date,0,[4],[999]],[date,1,[0],[300]],[date,0,[0],[-1]],
    [date,0,[1],[405]]
  ]}};
  assert.deepEqual([...view(index).keys()],['b']);
  assert.equal(view(index).get('b')[0].amount,405);
});
