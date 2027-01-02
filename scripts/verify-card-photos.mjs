import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import reviewed from '../dist/pack-card-data.mjs';

const root=new URL('../dist/assets/pack-cards/',import.meta.url);
export const credits=JSON.parse(readFileSync(new URL('credits.json',root)));
const digest=b=>createHash('sha256').update(b).digest('hex');

// Approvals cover individual fronts, never an entire organization's uploads.
const producerFronts={
  '8000500359358':'org-ferrero-france-commerciale front_fr-2-218',
  '4779039730276':'org-auga front_en-6-34',
  '4779039730306':'org-auga front_en-3-9',
  '4779039731167':'org-auga front_en-3-8',
  '5410126006360':'org-lotus-bakeries-france-sa front_es-19-152',
  '5410126006377':'org-lotus-bakeries-france-sa front_fr-22-127',
  '5411188110835':'org-danone-gmbh front_de-142-509',
  '5411188115472':'org-danone-ag front_de-64-222',
  '5413548280189':'org-ferrero-france-commerciale front_en-19-70',
  '7613037204797':'org-nestle-france front_fr-13-200',
  '7613037204889':'org-nestle-france front_fr-11-198',
  '7613287121783':'org-nestle-france front_fr-7-77',
  '8000500009673':'org-ferrero-france-commerciale front_it-16-79',
  '8000500129890':'org-ferrero-france-commerciale front_fr-36-201',
  '8000500269169':'org-ferrero-france-commerciale front_de-15-214',
  '8000500289877':'org-ferrero-france-commerciale front_en-11-75',
  '8000500310397':'org-ferrero-france-commerciale front_fr-36-311',
  '80135463':'org-ferrero-france-commerciale front_fr-59-324',
  '8076800195019':'org-barilla-france-sa front_de-37-2343',
  '8076800195033':'org-barilla-france-sa front_fr-47-379',
  '8076800195057':'org-barilla-france-sa front_hr-44-3570',
  '8076802085738':'org-barilla-france-sa front_en-74-3506',
  '8076802085981':'org-barilla-france-sa front_bg-50-3743',
  '8076808050440':'org-barilla-france-sa front_en-44-271',
  '8076808070882':'org-barilla-france-sa front_de-15-122',
  '8076809513388':'org-barilla-france-sa front_fr-67-1823',
  '8076809574631':'org-barilla-france-sa original-30-168',
  '8076809576352':'org-barilla-france-sa original-12-70',
  '8076809583503':'org-barilla-france-sa front_fr-2-18',
  '8076809585644':'org-barilla-france-sa front_fr-2-26',
  '8445290183286':'org-nestle-france front_fr-2-144',
  '8710447284117':'org-unilever-france-gms front_fr-5-71',
};

// These package photos show the variant and size. Pin the separate GTIN evidence.
const packEvidence={
  '3068320055008':'https://www.ufinternational.co.uk/products/evian-mineral-water-500ml',
  '7290112494290':'https://www.unileverfoodsolutions.co.il/product/קליק-חטיף-שוקולד-עוגי-65-גרם-11-HE-729025.html',
  '7290112494221':'https://www.unileverfoodsolutions.co.il/product/קליק-ביסקוויט-65-גרם-11-HE-720705.html',
  '7290116537375':'https://www.unileverfoodsolutions.co.il/product/65-11-HE-720706.html?ptp=1719&tp=2716',
  '7290112494238':'https://www.unileverfoodsolutions.co.il/product/קליק-כדורים-חלב-65-גרם-11-HE-834813.html',
  '7296073121183':'https://www.pricez.co.il/Item-Prices.html?P=47429',
  '7290000416021':'https://www.pricez.co.il/Item-Prices.html?P=63836',
  '011210000094':'https://ntzn.co.il/wp-content/uploads/catalog/index.html',
  '90162602':'https://www.pricez.co.il/Item-Prices.html?P=63985',
};

// Pin hashes of manually reviewed originals individually.
const originalFronts={
  '8713800139307':['original-5-35','37b7eb1fb058a5b502dfc2296720f533393feeaf4edcba6593ec2e07a697215b'],
  '5056784900970':['original-1-4','3bc96ad2f3f9852b01bf96ae12a81fdd5ca568fe48fc65ebf3b092c24c68847d'],
  '7290119500383':['original-1-3','0e5ac8d5bb1024acec71bd76f8c6e3eec10a21c1a2df430c36b11d386f4b9668'],
  '4009900546164':['original-1-27','dbb2f28542686673e7b84f28e58edb960cdd669bb28afc88e681283cf7d21825'],
  '8004690106600':['original-2-72','94d6ab13d4b3d452ac7c96654d48eaca40e66356fdb5e959188e446ff205d899'],
  '033984009554':['original-1-19','2ad0be330473a57291f3287402e9b90c46cd40a429b18c9194622645d6b087e0'],
  '080432402979':['original-3-18','e1078b4c7e9af375a16d6d95b706ac29d540941bf420142c3aa77bf5bc1ce6dc'],
  '3614273307833':['original-1-13','76565b8b4139d027ca17b0e6d413cda0da85ec20cbb12bb83da6751f2bba3e39'],
  '4823077639449':['original-1-46','e00c523fd8214c34a7ed0327de90a3ade0a5c9c7e1a546416bd6aa8ee4baf2d6'],
  '7290019310693':['original-1-6','39d126ca5d04a94d97c9eef8b58955359f6bc1c3542483730d4dc9d78b64df74'],
  '7290114311069':['original-1-13','7da87872e72d7a7ef5068e48fe3f2f6037d893356f0b5a9f81d4beb29f805298'],
  '7290000304663':['original-1-8','e887cc5c833d91ff6ac65a550258243baa935f0725f2789ab1a83a831a3ebb4c'],
  '7290016006377':['original-1-9','19ad62ca7c98da12cf995a5e0f0e64e858e7ce9499eaac15d0f77a97890d1cf6'],
  '4903001925784':['original-1-10','eaaab12079023fa5839c528fd15bd2c7fe6fc4deb9a6720b4a2cc49a74a2a27c','food'],
  '7290107645591':['original-1-10','851eba1718916f9cd2fb97a6a1fc05e32af0c5c1ce75552fdda79eff4d51dbd5','food'],
  '8008857300771':['original-1-15','14549b0aff7c83ca2c33d18297348ebadcd81098c3f0cdca50f9886b714926fb'],
  '4770166219818':['original-1-5','2e3b2a9ae5ab76f0093e2fd959efac29eed4ae741ae486023f7371acc1ac6b6f'],
  '5900189010645':['original-1-6','1ad42a05568b6bd37272006cc6ebaf8119a8263ae42147dc019c3e00608e0a73'],
  '7296073515357':['original-1-8','6de65b7662d9ad9ba15686ba7ff38e668eecc9c7334994f67b1472243afb39e4'],
  '8850632601104':['original-4-14','687fef166fde4170e525fdbc6a6da6fccdaa645f75494b248e5579353db048af'],
  '7296073597230':['original-1-9','3e7afb6f90445977939e3b87727aa7edcaac968bf91b992252ea0f5cf043cf94'],
  '7296089000274':['original-1-11','d2457351b29556c5e0c45533a22e9526e0aee7e9b1bee95f2f3cfccc0531f7e6'],
  '5941021010331':['original-1-14','bdf5da56a86965945d7d82f947ebf2485a776de1810920996e77f14cfa25834f'],
  '5941021017811':['original-1-8','baaea1bc4cff3beef48253b7c248d4c4b1d194d7083872af30d4353bc452e37f'],
  '8003340807775':['original-1-20','8dbb25efad77b41faead06b1f60be930d8420031cd353bee587802598dc81fb4'],
  '8693855006444':['original-1-5','f1fcb0151a5612b7bc7deb16da629c18cc85b9ec7f459e093d1ddbf4233ed1f5'],
  '7290004119133':['original-1-7','ada777310a17e86dd27010b9b97cdfd6ecc7e50557338ce16a5e4f00705300ff'],
  '7290017555287':['original-1-8','e5aa0775d2162b7c7dc354ed9969f2066b05107beeba7665af0495f50c10d4ff'],
  '038000845529':['original-14-50','bed9e674d91b0325c8d5a0bc6b0dbce6ff89016ac6acdcb5b1a90de4c0f3ce74'],
  '3600524150556':['original-2-10','4fd0738c0dcb03423ec8b06f85b9caef443043280164c037d3905368bbfa2ca0'],
  '7891024030974':['original-1-3','074c0a0d04b9897ed6bbf22e870f76453bcdf1e2ba33017f103a4eb60596310a'],
  '8693855000640':['original-1-6','ae9ce2f9cb6356562c07600420182952864abc7aaafb536438760ecc45a5a5fb'],
  '8718951560802':['original-1-5','9da0a79946607e38e7a08ab396416ddf19557fc6b68a4dffca9f6d3e18ea59e1'],
  '7290001427132':['original-1-3','f1eb9242d6ed99000cea1cf6d6fcdfec44389a4f3a32b7d07f8f1ef2ae0e4550'],
  '3337875656764':['original-1-12','db7bb0385e63e8593d1a4d7ec3c1f4340d2389ccdc88b6c8b23c69455d0ed694'],
  '4607025282914':['original-1-3','fd19d5a0ac8c75bcc2e44dad1ecab07ad8b8053bb671af47554e938eec001195'],
  '4820154727938':['original-1-3','b1fec3db45e45785603dd01033d9d8263499cbeae04b5c29aa7b908b08ba3fc4'],
  '7290006644480':['original-1-3','e67f9c70eab995534af7a69864ed5f5e1747905b21008cc228e07d2a8a8ba7ac'],
  '7290006775795':['original-1-10','91c0e6e0bc3ee110aebd8fb0cc2676f39e3fb94bfa36962aeb0d7334202e9e6f'],
  '033984005204':['original-7-24','0bc79af830d0fc28cb2c7d6dd35d80b1b4d80fad497c08030ad29bd5e020c396'],
  '851621000043':['original-1-24','d0649a42bab93dcba07108093d9066b00ca4a869629d957a610213f8fda78830'],
  '4001638095235':['original-1-10','cec0dd1fc35184ca253a6bc4a4d685d395262aa9811ac406974272ac058566cc'],
  '4820229032219':['original-1-3','956e26f2cdfed4e172335439c39ed372d85c36bdbe141a7142b5e905eaa0e915'],
  '5941021010348':['original-1-5','38f5008701455b36651fb1ff438b1e944ccd844238860610726099afa3cfe9b0'],
  '7296073363316':['original-1-5','e9d8b57efeda1e341c3a89f8680a90a9d235e1423ade5681ac378d766ee18eee'],
  '8594403709018':['original-1-9','e33f4739c5c98146e9dc955e7f50f31445fbf0a373f607c339f7ff9938d628af'],
  '4005900088031':['original-2-7','63ef9e1150c976547b0a53a349e3278ebb57f64c1e1a27bae3487110509d8c58'],
  '033984017351':['original-2-17','ed020d3b2e7d02aa2573ff49afdcf50dc50248a15a6dfe1566df88080e192e8d'],
  '033984041394':['original-1-6','8c910aa18978930a8516fa92744a68596ca044a22f684d167bad30d845aa7809'],
  '052100002453':['original-2-12','710d3227b04f93ef74b9aaa8b481a4ff86d495e3f21387ca05ce3f58764d01f4'],
  '7613287070722':['original-1-3','fa3a52512dd919ac89bb6cc25f5983d013d2f1fd912acc0724d3ec8c13852f89'],
  '810912031968':['original-1-5','5797f5cbafb0299d076d8cd8bdf5f4d079fe97f444ca06b91e5a428eb79237d9'],
  '7296073675167':['original-1-8','a54e579ee04b8eb4ae676035c0819314d1642fa53100ba07a1aef937eca0c62c'],
  '7290000529851':['original-1-4','3abd508b6f71967f0a5421a940ea3051b479b215be93d68b5c44cb4800c5b17b'],
  '5018357805884':['original-1-5','a524426667c56818a1b36b16492861c4ec3a4a5c49357b9daee68f2e9ef09854'],
  '7290020398598':['original-1-8','0d0d89e4c55ae799b3ca1a80c8774ac37ad476158779544fdd0687a7ba91e78a'],
  '7290115678376':['original-1-5','9cc2e88ebbf92e0a8c3685d797d84c9bcd6511a0399e629f34fd0d0e2fd1511f'],
  '7290122780338':['original-1-3','a567c957f6ab758cbbb71d2984d6d39f1258b9c99ff66432eee0d054fef5960e'],
  '7290119374946':['original-1-3','0ab97c22033aed512c0040a6e579177386f8999ea0168c9ceb54a4fe71e96982'],
  '5010038454831':['original-2-14','d446f6c51b2db69ef9ae26f8ac1410985b3505035b60fa8dca7da186e0b1bbab'],
  '7290122780253':['original-1-4','4d738f2c46afe0b48b3de125cf2f6c7ff573a73f7f3577e872651f86ab82a6bb'],
  '7290122780314':['original-1-4','bf7bf72090393ea96a65492de89aa01598cea53613c2e20335dd5019f90bb8ec'],
  '7290122780352':['original-1-3','974a1bcbc3e7e3d807d85fd6fb03cbf0bc01fb0a1d50a18abde8e526569c546b'],
  '7290122780376':['original-1-3','b63435de15d26ee1eaa744c603e8022fffc29c67ea553f0b727a120a02e983b2'],
  '7290119390717':['original-1-3','c2c23722310d1362b3cd2f0b209aca2f8b0b99b3cdb3b452d2f3eeeda58dd301'],
  '7290119390922':['original-1-4','9d72885c34a5efad59f5641c2527dda2f087d52e3171039dd5da60dd684e5f21'],
  '7290000041407':['original-1-4','a0b7d9f827a17f7b825e77c66e858fb71c6567a932ae11dba3528d8a3979d823'],
  '7290010002214':['original-3-10','96e369ad4dbb588b16b1b85317b2b314a45ac4ec4590eb6e0bd0f8d155c1fa25'],
  '7290006775047':['original-1-9','7d010254d1f732e53dc5d0925cdca3311d702418b00ecc46b5fd0888d1836d35'],
  '7290006775054':['original-3-16','04c4f642ee4dd52ff2f727a3c576f1e0460395a1002c2239a732766d7c82b2d1'],
  '5010677554398':['original-1-16','c3d16020b6476b88cde4894a9e4ff226685bcc48bf43c5f81cbb96fedd6bb52d'],
  '7290106724419':['original-1-10','1a4b51ee5d9d6a11e632335b191125b13d4b784a1198dd8d31fd67cdddfca474'],
  '72986424':['original-1-11','fff3e14bb14e0503adf0a4ecd447f85c1d7f942417ca8f9e675b5d68efcd3513'],
  '7290008754415':['original-2-5','8fa6a21ef36e72b45e1bb20772adfff7a25560574d38c1468020010fb90f9850'],
  '7290000176093':['original-1-3','8494502dd86ae32823cd3dd98f28050ff00cc319d8cd57a3a345cae9137adf38'],
  '7290018677322':['original-2-16','ba341c857ce9f59321b91e9361ec8c002091644328219a2ef715333ebccaa057'],
  '7290119760244':['original-1-7','77db377adee903c9f647cb2dadcb71696eb89ebf1aaec86a91e19ebb46b1c726'],
  '7290119371617':['original-1-11','68fc43ca672b520c2c520077bbb79528a0ad2a0f593e1ebd7add8b387646e2ff'],
  '097643044546':['original-3-22','2c43dac7faf57899cc55d4eee82c3a07dc52c087af4832a48f1205cd351c8970'],
  '7290000238029':['original-2-17','2dfe0924b22695606f03f449e00d8fa7eaccc6eb7a488f4d6ce3ac665f5af0c9'],
  '7290013927101':['original-1-15','851acdf5293730747496d4d5ddd50ec12a0725225dbbfb6fb921161d3dad44c0'],
  '8593868000050':['original-1-8','8a09219063b2c25f1ef34020b6194711df00150bd35eac24a3f9e42af33bec6e'],
  '4018722100188':['original-1-3','b43a80eab99184fc1a45711d71cce28cc4dfe636dff43b8e32210c3c8ec2c6e1'],
  '7290004137311':['original-1-12','443870e081e2654a31f7ef118ebaeddea9f5f19bd24301d40a4f6219496c211a'],
  '7290018938850':['original-1-6','72459dc4a224e177c659717cb0c45701c93245c966230c51c2e132d2b975c3d0'],
  '192333301647':['original-1-5','25ae756e34801aab6f4c5ce5fc6e56223f8432a7b45e5523e872b98e5f93908a','beauty'],
  '192333300381':['original-1-5','beec7a101bf9c9f39304f637b443d4ea931acb91c2dd0608ca11bdba2d88f3cb','beauty'],
  '80135876':['original-5-286','0de8e22d332c05f87c78bf29cfbf5deabc37d3a1b05ab14858f7361c75ee8875'],
  '7290020365637':['original-1-5','0ea9a081d81006b1e0e9ee9244b0dd4f39cc235d9d3917dd8bd34ca715dc6a74','beauty'],
  '602004111807':['original-1-5','cf848a9cc64ec23b616cad39911614cfcd5234719e8b135a15a3a6b68f517e9d','beauty'],
  '602004106667':['original-1-5','b9813350b4fe71d9ebe82014c93c396c26ac8c0df84b6927add2b30b18c84e2b','beauty'],
  '602004106643':['original-1-5','853bccde55e79147bd45c2ac6b1fc916a6a2d2e76c699067da1053a84bb272a3','beauty'],
  '7792860006218':['original-2-14','07eebb920e2d7c9fce458c014e4dd4a6c61125d49c0a33a644d7aa963b75409a'],
  '011210007253':['original-1-14','33688aab70ebdac4eb874af01b426c254c687f757990d523fd2755e316dbefa4'],
  '7290002129479':['original-1-12','18d2b09846328fe480ba082885d266f68959c35254f5edf4c09a1c66a68cf4f8'],
  '7290008757980':['original-2-21','0b0cecbdb4a6e1ca356ca094d9e778a4e06e5109bdbda3894a8907d68f9c40a8'],
  '8710502139017':['original-4-20','fc031ed028138531fcd894a72a40b0e453a772cb26041b6a7c16d8e25ec3dcd2'],
  '8710502470028':['original-1-12','77b247015e9bb58953da7b935c12e26d14e67da735e6a4ae6da0d4569db1a0ba'],
  '7290002881407':['original-1-10','a6ebffc9e13464744599deef181c7b565bec627cb8cf30f3aa3d9e2c864c1e09'],
  '7290005317200':['original-1-6','d1cf8afbd828f6ad5d632a9575b4b6b079746f3947ecb60ee3c2698d4ab052fb'],
  '7614500010310':['original-12-270','9fa050cc6cf64c6750b320e4118bb49672c72be5fe955173b83efa3bf0f6ddaf'],
  '7290000318127':['original-1-9','9ce967c339126e02d6722b1926b998e9ff176018aca00466f9c122f105f75387'],
  '7290013144157':['original-1-10','8bd4c06f22e8ac7af8852b9d0029fc05efe3e62d3069598e32f2f650528ec82f'],
  '8809576261110':['original-1-7','19836d5ac63c52ea329c8c1bd76cf95669c1fa5e33a558d32947856ac00cf495'],
  '052100002460':['original-1-23','86f6a94df46d20de19fa566d4c947e0b73a6c284bbfc513d9caf1a4b58c02c4d'],
  '052100006260':['original-2-28','5ca8a3936102669e80280398e649e00fd67734966507856c38c735a9c92b8c5a'],
  '4604248000349':['original-3-37','8c895c5575809fac5791ab39edd970fd83e619a042fc8cec4382cf7aa78f47e1'],
  '4823077634277':['original-6-49','31e496606c9fa71335cd8b74f3014bb7ee305a8921ed5777f7ac0b248cfe644f'],
  '8000380153466':['original-1-48','a3756f4409a115b04edb6d3482c3128f90539ddccb90204cf3fd9f343ef38c0c'],
  '8006837000918':['original-1-77','30a19feb2b4e207250dc7b80ff56ce7a108aa88aafff02be5b2029922cb9cde2'],
  '8410179100340':['original-3-31','a7a784e5f2250afadd13a14f276dc5d8f10fbf88b453d3d256a91c1b5fd95889'],
  '8425206000142':['original-4-30','0b41fe78ff7c5ef957ea3108ad9e3d852c342fc122e37cbffacf3b430007294a'],
  '9002859033360':['original-2-23','defd335288c8ef9eb8432cf6c0c72a31cce3967bd213c98d875d26e9497ddb4d'],
  '8003340099712':['original-1-31','6ba5a0e5040b39ebb661623e44c581393e820167556471123ecd22fa73c05ad8'],
  '5011007003005':['original-9-63','f0c804993670378d2b8ed74782292b4a21605927cb6fa1062f088271c357e8c7'],
  '4056489730354':['original-2-27','c26803bfa7a9c7ea3f4557b14c8c2c4a5cd76abdbf25d013387f2f20a0b02885'],
  '4607001414452':['original-4-27','124f4e66001392ea01710cd1c555907f9974c4b0599a815a9579e60cdbccc582'],
  '5411686700118':['original-2-51','945e8107a206732d4d0168da7b73252e2bac74d487e0a2fd730a2e90585bbc29'],
  '8850206250592':['original-3-15','d58fd9d0951c3583b78064ad203ba04ea4b856e9346b8dda5fee686a2f05717e'],
  '7290017617466':['original-1-17','b8930849255cd9b6828c091220adb28f17340b8f936fb2c35bd693a491b8bf32'],
  '7290100700396':['original-2-26','37c7b53bbc571198d7e91f37d1b6c7c5b89f52f5f592a619173bd2f025fb6e78'],
  '7290113763043':['original-1-24','421640680f387a95ffe1578cf7b74e3c7eb9fab73ee2c9f256cce1c17de57633'],
  '097643070248':['original-1-17','ca1fa5b3e499b29b76bfd4e210012db4d558abbb76a7625b6f4110c5247bb6c5'],
  '097643082548':['original-1-16','d5360c65883bf134c21ff9758abb653e0499810229bc9ed765fc7f38984f4303'],
  '3523230038751':['original-1-41','4eb276eaf95dfe057c07743fb0d2a1825d029f037df4df978c4fb83469d0d021'],
  '4823077633324':['original-1-56','4ad7be8c80afdbee06bfbdd7a7f0b20614a4220e67d8ad6c0bcb8db56dac9ab8'],
  '7622202257506':['original-1-35','e6226a7edd0eead2fa1c1e28caaf45eb706770b531b24e330a9bace62b6bf281'],
  '8017450002104':['original-2-18','7c9698099d6b29fb3bb586cb6681c705a8d9931b72d1877ce1a6fe4e306d1133'],
  '3179732348913':['original-2-65','d348156425d9f1445a2879a6bf24e1f3251cc3811921b708a6ad750023c229ab'],
  '72909768':['original-1-21','2fc867ddd9e74ef0ed4c61224e925fd1956b2bfa7e479fe6d93405cc9c603211'],
  '049000067729':['original-10-88','c6deacfc6018341c4fa3b5b2a2c3fbe012dc9565fa9b6204dfb84a321c427ad2'],
  '7290108353006':['original-3-10','22d8a0dd6b37ce7a1ea3c2bab79cb5eab59dbd9a33f063b04fe64f82887a1b8d'],
  '8004030352612':['original-8-105','fba1579e213a65dc3af57a693b884cefd0d62f992fb2317036f799310b2e5787'],
  '4000417013002':['original-1-67','e659e6a3f52bbecf0e4e8dfeae1b471729ab0488287db12ada704cba947dd868'],
  '5014271330426':['original-5-35','141cbd6101f867f7dc471b26098a48d2eeb880e537a59313e1b61ecfdce74302'],
  '8001250861764':['original-1-84','c98dbd246522ea44890410b74bbb8f762c6b93bf4116813a5bbdd904c9414c68'],
  '070970475337':['original-2-52','9e3e4252b5e70f5b09607fb39b2d1d8bfb9ac37320f4982f5a47a1475defd0d6'],
  '8008698005231':['original-15-145','cfdac9c5df6dec0e8a9970534e451a5f829ea3b26d11326e61edd56ae415dcf1'],
  '7290000474502':['original-2-7','43859f872d460682b860cebd8e4e72d0c3f27f55fbf6d7e5e6dfa8fd24c929ae'],
  '7290114310536':['original-2-12','b14da57b3b7305b3bc53a7f9d963add8271a6c060bd1abcf91f1f93898ebebd5'],
  '4750616001217':['original-1-9','45a8ba0500135be56706fe17a2201709f15b11213e8e7cbe0b5bc2b1c6a359dc'],
  '5000289925440':['original-2-64','871550c0e1e9a3708c83ab35b1b9e6acdd4d27c0255cb42a6bc86e2f32cf60d7'],
  '5411681014005':['original-14-119','e27fda35376f4158ca20ebf50237bea38113a798a26b4120f276ddd22d6f27f3'],
  '7290000120874':['original-4-29','7f5196c714adcd52532f9c84b4f0178dd28242aebc7d82c8d2b5825f4cdbae47'],
  '8076809574631':['original-30-168','39f3549d4908cec8ab38d22208617a3c6a5651f0775a6ce795fe547f81598d99'],
  '8076809576352':['original-12-70','6a5f71e29edfbed709808c1d0adf855008806b90ebbd1daf120b7fddca16be99'],
  '7290006775894':['original-3-21','3133231090ea91a24cc1fac51a6b4c88795584b111692314c0a0ad877a512274'],
  '7610008056874':['original-1-14','ee31252c41fe48afe61fa5f266325fae00ce0cb2fd820f14997665a3cb6e50b8'],
  '712963004390':['original-1-15','2c443e0e4e4294116e1ca7ef4f08312b48f3783dacc6a7216183ca8820d95e5a'],
  '3474636397891':['original-3-19','5c10bd4217cc3f07203471845f12d62d874aeb0561f7c60eedad4c8a01ba3314','beauty'],
  '3474636954766':['original-1-10','abb1b2f141eca01153d81d5c90fe805ca5e63c7d765b3e0d5061c5a5a41e8c00','beauty'],
  '8710447275313':['original-1-14','c86da8b9309c944305082014414c2a8de1f6c1d372c284559f5cb2f4e6423657','beauty'],
  '8901138509231':['original-7-34','e7a3d3c6bfb31dfd274f905ef8e3e540aea41c601a99b246c95fcc641c35d508','beauty'],
  '9000100549837':['original-1-4','fce17c8581576bcb8e8fc430f50a3b1cff8a5fe0c728d26372a217dbdc58c5d8','beauty'],
  '7290110557478':['original-1-5','14f208832c3b24e07c57150a08fe31a0310bee38373e57e4c938b067109f7a9d'],
  '7290112349668':['original-1-20','6f99d9e11c66ac2e8697f35d47821530fa3fd740fb6e2ea9023aa6779ad7df4e'],
  '8008660210052':['original-9-26','f932809e69e5913fbe7ecff662c6d5e4bd96dbfd608b31c246aea56d17a152d6'],
  '5000396037531':['original-9-64','2fd5f514131d394adecc06addc5154cfd6fdf28d1602894b1d5dfdac3f83ad2d'],
  '4014400901405':['original-15-167','087e559545a357e6cb98be3ab0bb2a0011ee7efedf7151da8d884871e4bfd086'],
  '4014400904307':['original-11-36','61299c5fe4362a0ad899e78d9a84b4aab7a51a0919d4784afb6eb5f995c771bc'],
  '7290001247723':['original-2-15','8099a51ed6ce7776ceacde9ecf7545743009a077fc9eddadab84dd053ea97159'],
  '6111251460230':['original-1-27','195508b8de9f24f617200d68d95a8a02e45f53a11aa040aec9992a8766cfc790'],
  '7290000168173':['original-4-83','5b18ab177bbe8d7b879d009b8b0ae0bd8b3a46e621c77c1552ee515b7590b50b'],
  '033617322616':['original-7-119','d6f61cd8bcfc4deba04003dc1cb74229974b02f6ff547ed9d338811689778b87'],
  '728229123590':['original-6-47','d5a6541561d20026a8ba2f30c107c6e813b2a8ee60f19383cee7ad57117a4d6c'],
  '051500255162':['original-16-211','54a8a3676059329ab6a15d058c78be889bbb97f753ac64827b950612b47fdd17'],
  '4018722343158':['original-8-32','86a95fe74b4002a9d35af20f1e2f456ead07df77dcc524a50300b991ce9a2dc6'],
  '030000063545':['original-7-51','1147031cc9c45273587c3551d165b508e081fc790b82f6b36bf1ce5f1d260cee'],
  '9351450004249':['original-1-14','bc39b640ac392d2041e3149e63b97462947b84b585529933f774331f257bffa8'],
  '8000380152704':['original-1-13','5c244a046d9924d000dc734f519db219e89bb1c42fc9155b8512ba5673ffe216'],
  '7290013121035':['original-1-15','61208f94bb7cd2418768adb572c1ea44a1318c44e1ec44123f9669e717166fe9'],
  '7610400075794':['original-1-20','37216e01c65106dc1733bc73a01df41c8e651bb453fa76e3fb46aa1f564e7739'],
  '7622210406354':['original-10-176','54c38547560283301fc7dfec17eb0b7fc203a4170eaa0f0387504752a51dda53'],
  '077975095133':['original-1-29','c62ee5775182af3262b5b23d6f90635db0c6ee07230dc1c197174c92e6b17868'],
  '7290000311135':['original-1-16','3d9afb8a19b65d24a3e027ea355f3941e431ab113a02b08c4baf0efd9ba87fea'],
  '049000014266':['original-2-58','58b23bb7ff19f0207a41a4bc33cac421613e1533a5b740f5c8175e22090176bf'],
  '8008698033876':['original-1-58','d414c5ac3a9221ff81a515a5d9bf8e3d3f639e1dac767346dd76e92a7e5f9c36'],
  '3574661287201':['original-2-15','048bbaa70d2e895f2a0ffc5233a4546e6f81c34061c813a720b919cbb95d380e'],
  '4018722343141':['original-1-35','4bba3f551c454e4a36c493728f2cc517025d5a705f150f484287b0b5d519fab9'],
  '031200001597':['original-1-23','c5c50ed009bbe110df8ba02a2baa4b3a9440b726d8d049086d773f3abdec9f23'],
  '043427130516':['original-1-15','8e265ae9ca30f5e64b8602b75f4e34ee1058226e55bcce1078ac48b39e741d02'],
  '3046920023368':['original-2-17','617266c6879066b622f37cb0302901a0886076bbf27efdc2a281fb27e5eb7b60'],
  '016000189102':['original-9-47','e0bf2617952e0469078353505292bb0bcf7c31932fbdabd48b089926038095ca'],
  '7290010328253':['original-1-20','1daf11486292662d1a965abbb98a25be38f91b484c21ed56d432d8c36209ddef'],
  '7290111568206':['original-2-7','6f53664f970799288dc9cfcc344864f59887d7e2ffde9b3a08d4c52fd384902c'],
  '7290011499419':['original-1-19','0894dc65678f94e553ab1b3c74ae555f9d29e385c249b6b66d695fbdac14824e'],
  '7622201139278':['original-1-23','feac164b594681ef13f894711fe530af03e66c19cf7830bae9e456314d6d2db9'],
  '7290006764072':['original-1-13','56635a6e417762968c00aee2c848d750fe51f1783214e8f0ab4c7a501d47c716'],
  '7290102399796':['original-1-25','a6950672f840611a0d1cb4bcabe1f4dfdf66da2969d9f2792182ece5c9957297'],
  '7290110577254':['original-1-39','8a302206f11ab0fdb29813ed475cb8d63cdefa99d416c4ad1874b269d1b1c2b9'],
  '4014400904376':['original-1-34','9f63859ab6e86fb148012eac75ea185b2830189a30a7f14a1e56d4a0103c8ef0'],
  '7290013144768':['original-1-11','2bcb68f4096fd52a032bc927243250cd5ee733d8cac7f6cde18c176bf975e881'],
  '7290002019787':['original-5-23','67d905af45863cc1709470fb2c3e88c5e4a390d3814cfccbbbc862c636a228ca'],
  '8003340091280':['original-1-25','2753ed28b840cadfa35d028a8a1ff6a19560a10e52935305c35946382d1bb9e3'],
  '7290112968807':['original-5-27','4934d1bf000315b4ea5fc2a5dd07f1913e7438b5e806af7e769bed8aa707750f'],
  '5000189363069':['original-8-170','93f8d3b03256bdd8263dd8bead48dde714f4cfc290aba013f6c857e97355a352'],
  '7290000040080':['original-1-17','d6d01be48fde5a02e31504a81440ae1e568fa4fd0c5e95de4aa5ae9c9b96f4ec'],
  '8711000362631':['original-3-25','5752b088582e5c796ef8874c734593cb9f0094ffb68b81211bc9f06f8e74c5b4'],
  '4823077645891':['original-1-36','4721293b3a89335a1b318998a5c8a55b995a5d0264e0c7e91e7a6c87177f7838'],
  '8711000362747':['original-4-30','a4e794cb332b82a6f074f2998b5ac3b2782aaf9b893589a85bce9ba5c37a8fc8'],
};

// Only the photographer's CC0 core row is approved. The larger dataset mixes licenses.
function verifyKeetly(row,r){
  const revision='34cea82c9810d1be15ccfb01126a36ae146587e9';
  const repo='https://github.com/kritikachugh/keetly_datasets';
  const folder='product/041501519455';
  const blob=repo+'/blob/'+revision+'/';
  assert.equal(row.id,'041501519455');
  assert.equal(row.provider,'keetly');
  assert.equal(row.commons,undefined);
  assert.equal(row.code,row.id);
  assert.equal(r.code,row.id);
  assert.equal(r.revision,revision);
  assert.equal(r.selection,'own-photography');
  assert.equal(r.uploader,'Keetly');
  assert.equal(r.credit,'Keetly Product Dataset, original photography');
  assert.equal(r.product,repo+'/tree/'+revision+'/'+folder);
  assert.equal(row.product,r.product);
  assert.equal(r.source,blob+folder+'/front_cover.jpg');
  assert.equal(r.sourceHash,'c42f1eb074870297ca92925e236b29674eb7b5f58ba69e5d375bbf1224161d7f');
  assert.equal(r.barcodeSource,blob+folder+'/barcode.jpg');
  assert.equal(r.barcodeHash,'94857428619f2a9795d4e178690af39f9fd27f2092dd3bd9367c50ddcfee2838');
  assert.equal(r.indexSource,blob+'keetly_core_65.csv');
  assert.equal(r.licenseSource,blob+'LICENSE-DATA.md');
  assert.equal(r.label,'CC0 1.0');
  assert.equal(r.license,'https://creativecommons.org/publicdomain/zero/1.0/');
  assert.equal(row.label,r.label);
  assert.equal(row.license,r.license);
}

export function validateCards(rows=reviewed,db=credits){
  const files=new Set(readdirSync(root));
  files.delete('credits.json');
  assert.equal(db._licenses.database,'https://opendatacommons.org/licenses/odbl/1-0/');
  assert.equal(db._licenses.contents,'https://opendatacommons.org/licenses/dbcl/1-0/');
  assert.equal(Object.keys(db).length,Object.keys(rows).length+1);
  for(const [id,row] of Object.entries(rows)){
    const r=db[id];
    assert(r&&row.id===id&&row.name&&row.size&&row.hash===r.hash&&row.revision===r.revision,id);
    assert(r.uploader&&row.uploader===r.uploader&&r.changes&&r.credit,id);
    assert.match(r.hash,/^[a-f0-9]{64}$/);
    assert.match(r.sourceHash,/^[a-f0-9]{64}$/);

    assert.equal(row.provider,r.provider);
    assert.equal(row.commons,r.commons);
    if(r.provider==='keetly'||id==='041501519455'){
      verifyKeetly(row,r);
    }else if(r.commons){
      assert.equal(r.provider,undefined);
      if(id.startsWith('produce:')){
        assert.match(id,/^produce:[a-z-]+$/);
        assert.equal(r.selection,'produce');
      }else{
        assert.ok(Object.hasOwn(packEvidence,id));
        assert.equal(r.selection,'pack-variant');
        assert.ok(r.subject);
        assert.equal(decodeURI(r.identitySource),packEvidence[id]);
      }
      assert.equal(r.product,r.commons);
      assert.equal(decodeURIComponent(r.commons),'https://commons.wikimedia.org/wiki/File:'+r.revision);
      assert.equal(row.license,r.license);
      assert.equal(row.label,r.label);
      const licenses={
        'Public Domain':r.commons,
        'CC0 1.0':'https://creativecommons.org/publicdomain/zero/1.0/',
        'CC BY 3.0 us':'https://creativecommons.org/licenses/by/3.0/us/',
        'CC BY 4.0':'https://creativecommons.org/licenses/by/4.0/',
        'CC BY-SA 3.0 de':'https://creativecommons.org/licenses/by-sa/3.0/de/',
        ...Object.fromEntries(['2.5','3.0','4.0'].map(v=>['CC BY-SA '+v,'https://creativecommons.org/licenses/by-sa/'+v+'/'])),
      };
      assert.ok(Object.hasOwn(licenses,r.label));
      assert.equal(r.license,licenses[r.label]);
      assert.equal(new URL(r.source).origin,'https://upload.wikimedia.org');
      assert.equal(decodeURIComponent(new URL(r.source).pathname.split('/').pop()),r.revision);
    }else{
      assert(typeof r.uploader==='string'&&r.uploader.trim(),`Missing photo uploader for ${id}`);
      assert.equal(r.selection==='collective',r.uploader==='openfoodfacts-contributors',`Collective uploader mismatch for ${id}`);
      assert.match(id,/^(?:\d{8}|\d{12,14})$/);
      assert.match(r.code,/^(?:\d{8}|\d{12,14})$/);
      assert.equal(r.code,row.code);
      assert.equal(r.code.padStart(14,'0'),id.padStart(14,'0'));
      assert.equal([...r.code].reverse().reduce((a,x,i)=>a+Number(x)*(i%2?3:1),0)%10,0);
      assert.ok(!r.provider||['beauty','petfood','products','food'].includes(r.provider));
      const domain='open'+(r.provider||'food')+'facts.org';
      assert.equal(r.product,'https://world.'+domain+'/product/'+r.code);
      assert.equal(r.license,'https://creativecommons.org/licenses/by-sa/3.0/');
      const original=r.revision.startsWith('original-');
      if(original||Object.hasOwn(originalFronts,id)){
        const [revision,hash,provider]=originalFronts[id]||[];
        assert.deepEqual([r.revision,r.sourceHash,r.provider],[revision,hash,provider],`Unreviewed original for ${id}`);
      }else assert.match(r.revision,/^front_[a-z]+-\d+-\d+$/);
      if(r.provider){
        assert.ok(['community','collective'].includes(r.selection));
        const [tag,number,version]=r.revision.split('-');
        const folder=r.code.length>9?r.code.replace(/^(...)(...)(...)/,'$1/$2/$3/'):r.code;
        const fileStem=original?number:tag+'.'+version;
        assert.equal(r.source,'https://images.'+domain+'/images/products/'+folder+'/'+fileStem+'.400.jpg');
      }else{
        assert.equal(r.source,'https://openfoodfacts-images.s3.eu-west-3.amazonaws.com/data/'+
          r.code.padStart(13,'0').replace(/^(...)(...)(...)/,'$1/$2/$3/')+'/'+r.revision.split('-')[1]+'.jpg');
      }
      assert.ok(['producer','plain','community','collective','contributor-org'].includes(r.selection));
      const organization=['org-app-foodbowel','org-database-sciensano'].includes(r.uploader);
      assert.equal(r.selection==='contributor-org',organization,`Organization uploader mismatch for ${id}`);
      if(r.selection==='producer'||producerFronts[r.code]||(!organization&&r.uploader.startsWith('org-'))){
        assert.equal(r.selection,'producer',`Producer classification for ${id}`);
        assert.equal(producerFronts[r.code],r.uploader+' '+r.revision,`Unreviewed producer front for ${id}`);
      }
    }
    const file=r.hash+'.webp';
    assert(files.delete(file),id);
    const image=readFileSync(new URL(file,root));
    assert.equal(digest(image),r.hash);
    assert.equal(image.toString('ascii',8,16),'WEBPVP8X');
    assert.equal(image[20]&20,20);
    assert(image.includes(r.license)&&image.includes(r.source),id);
    const contributor=['community','collective','contributor-org'].includes(r.selection)||image.includes(' | community | ')||image.includes(' | collective | ')||image.includes(' | contributor-org | ');
    if(contributor){
      assert.equal(r.credit,r.provider==='products'?'© Open Products Facts contributors':'© Open Food Facts contributors');
      assert.equal(r.label,'CC BY-SA 3.0');
    }
    if(contributor||r.commons||r.provider==='keetly'){
      const attribution=[r.credit,r.uploader,r.product,r.source,r.revision,r.label,r.license,r.changes].join(' | ')
        .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
      // The initial produce exports ended immediately after the adaptation note.
      const legacy=r.selection==='produce'&&image.includes(attribution+'</rdf:li>');
      assert(legacy||image.includes(attribution+' | '+r.selection+' | '+r.sourceHash),`Embedded attribution mismatch for ${id}`);
    }
  }
  assert.equal(files.size,0);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  validateCards();
  console.log('Verified package and produce photo credits:',Object.keys(reviewed).length);
}
