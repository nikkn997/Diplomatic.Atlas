import assert from 'node:assert/strict';
import {marcRows,parseFeed,indicoRows} from './cloudflare_refresh.mjs';
const xml='<marc:collection><marc:record><marc:controlfield tag="001"> 123 </marc:controlfield><marc:datafield tag="245"><marc:subfield code="a">Test resolution</marc:subfield></marc:datafield><marc:datafield tag="191"><marc:subfield code="a">A/RES/81/1</marc:subfield></marc:datafield></marc:record></marc:collection>';
assert.equal(marcRows(xml)[0].symbol,'A/RES/81/1');
assert.equal(marcRows(xml.replace('A/RES/81/1','Other document')).length,0);
const rss='<rss><channel><item><title>Sample published news headline</title><link>https://news.un.org/en/story/test</link><pubDate>Thu, 26 Nov 2026 12:00:00 GMT</pubDate></item></channel></rss>';
assert.equal(parseFeed(rss,'un',Date.parse('2026-11-26T13:00:00Z')).length,1);
assert.throws(()=>parseFeed('<html>challenge</html>','un'));
console.log('Stability: namespace-aware voting metadata, RSS source validation and rejection of non-feed responses: OK');

const picture='https://global.unitednations.entermediadb.net/assets/mediadb/services/module/asset/downloads/preset/Collections/test.jpg/image560x340cropped.jpg';
assert.equal(parseFeed(rss.replace('</item>','<enclosure url="'+picture+'" type="image/jpeg"/></item>'),'un',Date.parse('2026-11-26T13:00:00Z'))[0].image,picture);
const conference='<tr class="event"><td class="time"><span title="Ongoing from 26 Nov 2026, 08:00 until 27 Nov 2026, 18:00.">ongoing</span></td><td class="title"><a class="js-mathjax" href="/event/123/">Test conference</a><span class="location-info right"><span class="text">Palais des Nations, Geneva, Switzerland</span></span></td></tr>';
assert.equal(indicoRows(conference,'2026-11-26',Date.parse('2026-11-26T12:00:00Z'))[0].city,'Geneva');
console.log('UN publisher previews and scheduled conference location tests: OK');

const rollCall=xml.replace('</marc:record>','<marc:datafield tag="967"><marc:subfield code="c">FRA</marc:subfield><marc:subfield code="d">Y</marc:subfield></marc:datafield><marc:datafield tag="967"><marc:subfield code="c">DEU</marc:subfield></marc:datafield></marc:record>');assert.equal(marcRows(rollCall)[0].ballots.FRA,'Y');assert.equal(marcRows(rollCall)[0].ballots.DEU,undefined);console.log('Explicit roll call only: OK');

const {readFileSync}=await import('node:fs');const {runInNewContext}=await import('node:vm');const vm={window:{}};runInNewContext(readFileSync(new URL('./intelligence.js',import.meta.url),'utf8'),vm);const compare=vm.window.AtlasIntelligence.comparable;const sample=[{symbol:'A/RES/1',date:'2026-01-01',ballots:{FRA:'Y',DEU:'Y'}},{symbol:'A/RES/2',date:'2026-02-01',ballots:{FRA:'N',DEU:'A'}},{symbol:'A/RES/3',date:'2026-03-01',ballots:{FRA:'Y'}}];assert.equal(compare(sample,'FRA','DEU','','A/').length,2);assert.equal(compare(sample,'FRA','DEU','','A/','2026-02-01','2026-12-31').length,1);console.log('Intelligence: absent votes excluded, date filter checked');

const av=vm.window.AtlasIntelligence;assert.equal(av.voteSummary(sample,'FRA','DEU').n,2);assert.equal(av.voteSummary(sample,'FRA','DEU').same,1);assert.equal(av.pctChange(10,15),50);assert.equal(av.pctChange(0,15),null);assert.equal(av.modelVote([true,true,true,true,true],'sc').adopted,true);assert.equal(av.modelVote([true,true,true,true,false],'sc').veto,true);console.log('Advanced: coverage, percent changes, fictional model rules: OK');

const file=av.ics([{id:'test',scheduled:true,date:'2026-12-05',title:'Test, meeting; agenda',city:'Geneva',source:'https://indico.un.org/event/1/'}]);assert.ok(file.includes('DTSTART;VALUE=DATE:20261205'));assert.ok(file.includes('Test\\, meeting\\; agenda'));assert.ok(!file.includes('function timeline'));console.log('Calendar escaping: OK');
