(function () {
  'use strict';
  if (window.__siteLocaleV1) return;
  if (/(^|\/)(checkouts?|checkout)(\/|$)/i.test(location.pathname)) return;
  window.__siteLocaleV1 = true;

  var current = document.currentScript;
  var cfg = current ? current.dataset : {};
  var shopify = !!(window.Shopify && window.Shopify.shop);
  var currencyEnabled = !shopify && cfg.currency !== 'off';
  var base = cfg.baseCurrency || 'AUD';
  var broad = cfg.currency === 'on';
  var pageLang = (document.documentElement.lang || 'en').toLowerCase();
  var source = pageLang.split('-')[0] || 'en';
  if (source === 'zh') source = /hant|tw|hk/.test(pageLang) ? 'zh-TW' : 'zh-CN';
  if (source === 'fil') source = 'tl';

  var languages = {
    en:'English', th:'ไทย', 'zh-CN':'简体中文', 'zh-TW':'繁體中文',
    ja:'日本語', ko:'한국어', vi:'Tiếng Việt', id:'Bahasa Indonesia', ms:'Bahasa Melayu',
    tl:'Filipino', fr:'Français', de:'Deutsch', es:'Español', it:'Italiano',
    pt:'Português', nl:'Nederlands', ru:'Русский', ar:'العربية', hi:'हिन्दी',
    pl:'Polski', tr:'Türkçe', sv:'Svenska', da:'Dansk', no:'Norsk', fi:'Suomi',
    el:'Ελληνικά', cs:'Čeština', hu:'Magyar', ro:'Română', uk:'Українська',
    he:'עברית', bn:'বাংলা', pa:'ਪੰਜਾਬੀ', km:'ខ្មែរ', lo:'ລາວ', my:'မြန်မာ'
  };
  var langMap = {}, curMap = {};
  function group(map, value, countries) {
    countries.split(' ').forEach(function (c) { map[c] = value; });
  }
  group(langMap,'en','AU US GB NZ CA IE PH SG ZA IN NG KE GH MT');
  group(langMap,'hi','XX'); // IN uses English by default
  group(langMap,'th','TH'); group(langMap,'zh-CN','CN'); group(langMap,'zh-TW','TW HK MO');
  group(langMap,'ja','JP'); group(langMap,'ko','KR KP'); group(langMap,'vi','VN');
  group(langMap,'id','ID'); group(langMap,'ms','MY BN'); group(langMap,'fr','FR MC LU SN CI CD CM');
  group(langMap,'de','DE AT LI'); group(langMap,'es','ES MX AR CL CO PE VE EC GT CU BO DO HN PY SV NI CR PA UY');
  group(langMap,'it','IT SM'); group(langMap,'pt','PT BR AO MZ'); group(langMap,'nl','NL BE SR');
  group(langMap,'ru','RU BY KZ'); group(langMap,'ar','SA AE EG QA KW OM BH JO LB MA DZ TN IQ');
  group(langMap,'pl','PL'); group(langMap,'tr','TR'); group(langMap,'sv','SE');
  group(langMap,'da','DK'); group(langMap,'no','NO'); group(langMap,'fi','FI');
  group(langMap,'el','GR CY'); group(langMap,'cs','CZ'); group(langMap,'hu','HU');
  group(langMap,'ro','RO MD'); group(langMap,'uk','UA'); group(langMap,'he','IL');
  group(langMap,'bn','BD'); group(langMap,'km','KH'); group(langMap,'lo','LA'); group(langMap,'my','MM');

  group(curMap,'EUR','AT BE BG HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES AD MC SM VA ME XK');
  ('AU:AUD US:USD PR:USD EC:USD SV:USD GB:GBP TH:THB CN:CNY TW:TWD HK:HKD MO:MOP JP:JPY KR:KRW VN:VND ID:IDR PH:PHP SG:SGD MY:MYR IN:INR NZ:NZD CA:CAD CH:CHF LI:CHF SE:SEK NO:NOK DK:DKK PL:PLN CZ:CZK HU:HUF RO:RON TR:TRY RU:RUB UA:UAH BR:BRL MX:MXN AR:ARS CL:CLP CO:COP PE:PEN ZA:ZAR AE:AED SA:SAR QA:QAR KW:KWD BH:BHD OM:OMR EG:EGP IL:ILS PK:PKR BD:BDT LK:LKR NP:NPR KH:KHR LA:LAK MM:MMK KZ:KZT NG:NGN KE:KES MA:MAD IS:ISK').split(' ').forEach(function(x){var p=x.split(':');curMap[p[0]]=p[1];});

  function get(k, area) { try { return (area || localStorage).getItem(k); } catch(e) { return null; } }
  function put(k, v, area) { try { (area || localStorage).setItem(k,v); return true; } catch(e) { return false; } }
  function jsonGet(k, area) { try { return JSON.parse(get(k,area) || 'null'); } catch(e) { return null; } }
  function validLang(l) { return !!l && Object.prototype.hasOwnProperty.call(languages,l); }

  function timedJSON(url, ms) {
    return new Promise(function(resolve,reject) {
      var ctrl = window.AbortController ? new AbortController() : null;
      var timer = setTimeout(function(){ if(ctrl) ctrl.abort(); reject(new Error('timeout')); },ms);
      try {
        fetch(url,{credentials:'omit',signal:ctrl ? ctrl.signal : undefined})
          .then(function(r){if(!r.ok) throw new Error('HTTP '+r.status);return r.json();})
          .then(function(d){clearTimeout(timer);resolve(d);},function(e){clearTimeout(timer);reject(e);});
      } catch(e) { clearTimeout(timer); reject(e); }
    });
  }

  function browserLocale() {
    var nav = navigator.language || 'en', parts = nav.split('-');
    var l = parts[0].toLowerCase();
    if(l === 'zh') l = /hant|tw|hk|mo/i.test(nav) ? 'zh-TW' : 'zh-CN';
    if(l === 'fil') l = 'tl';
    var region = '';
    parts.slice(1).forEach(function(p){if(/^[A-Z]{2}$/i.test(p)) region=p.toUpperCase();});
    return {country:curMap[region] || langMap[region] ? region : '', lang:validLang(l)?l:'en', fallback:true};
  }
  function locate() {
    var cached=jsonGet('siteLocale.geo',sessionStorage);
    if(cached && cached.country && Date.now()-cached.time < 30*60*1000) return Promise.resolve({country:cached.country});
    function save(c) {
      if(!/^[A-Z]{2}$/.test(c || '')) throw new Error('country unavailable');
      put('siteLocale.geo',JSON.stringify({country:c,time:Date.now()}),sessionStorage);
      return {country:c};
    }
    return timedJSON('https://get.geojs.io/v1/ip/country.json',2200)
      .then(function(d){return save(d.country);})
      .catch(function() {
        return timedJSON('https://api.country.is/',1500).then(function(d){return save(d.country);});
      })
      .catch(function(){return browserLocale();});
  }

  function cookieDomains() {
    var h=location.hostname, out=[''];
    if(h === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(h)) return out;
    var p=h.split('.');
    for(var i=0;i<p.length-1;i++) {
      var d=p.slice(i).join('.');
      out.push(d); out.push('.'+d);
    }
    return out;
  }
  function readCookie() {
    var m=document.cookie.match(/(?:^|;\s*)googtrans=([^;]*)/);
    if(!m) return '';
    try{return decodeURIComponent(m[1]);}catch(e){return m[1];}
  }
  function setCookie(lang) {
    var secure=location.protocol==='https:'?'; Secure':'';
    var h=location.hostname;
    cookieDomains().forEach(function(d){
      document.cookie='googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax'+secure+(d?'; domain='+d:'');
    });
    if(lang !== source) {
      var v='/'+source+'/'+lang;
      document.cookie='googtrans='+v+'; path=/; SameSite=Lax'+secure;
      if(h.indexOf('.')>0) document.cookie='googtrans='+v+'; path=/; domain='+h+'; SameSite=Lax'+secure;
    }
  }

  var lang=source, currency=base, rates=null, ratesPromise=null;
  var host, root, langSelect, currencySelect, googleBox, googleLoaded=false;

  function makeUI() {
    host=document.createElement('div');
    host.id='site-locale-switcher';
    host.className='notranslate';
    host.setAttribute('translate','no');
    document.body.appendChild(host);
    root=host.attachShadow ? host.attachShadow({mode:'open'}) : host;
    var style=document.createElement('style');
    style.textContent=
      ':host{all:initial!important;position:fixed!important;left:12px!important;bottom:calc(12px + env(safe-area-inset-bottom,0px))!important;z-index:2147483000!important;display:block!important;max-width:calc(100vw - 24px)!important}'+
      '.bar{display:flex;align-items:center;gap:4px;padding:4px 7px;background:rgba(255,255,255,.96);color:#222;border:1px solid rgba(0,0,0,.2);border-radius:9px;box-shadow:0 2px 8px rgba(0,0,0,.12);font:12px/1.4 system-ui,sans-serif}'+
      'select{box-sizing:border-box;max-width:112px;height:28px;margin:0;padding:2px 4px;border:0;border-radius:4px;background:transparent;color:#222;font:inherit;cursor:pointer}'+
      'select:focus-visible{outline:2px solid #2864b4;outline-offset:1px}'+
      '.currency{width:66px;border-left:1px solid #ddd!important;border-radius:0}'+
      '@media print{:host{display:none!important}}';
    // Inline selectors inherit the surrounding page font where possible.
    try {
      var font=getComputedStyle(document.body).fontFamily;
      var bar=document.createElement('div'); bar.className='bar';
      if(font) bar.style.fontFamily=font;
      root.appendChild(style); root.appendChild(bar);
      var globe=document.createElement('span'); globe.textContent='🌐'; globe.setAttribute('aria-hidden','true'); bar.appendChild(globe);
      langSelect=document.createElement('select'); langSelect.setAttribute('aria-label','Language');
      var langs=Object.assign({},languages);
      if(source && !langs[source]) langs[source]=source.toUpperCase();
      Object.keys(langs).forEach(function(k){var o=document.createElement('option');o.value=k;o.textContent=langs[k];langSelect.appendChild(o);});
      langSelect.value=lang; bar.appendChild(langSelect);
      langSelect.addEventListener('change',function(){
        var chosen=langSelect.value;
        manualLang=chosen;
        put('siteLocale.language',chosen);
        applyLanguage(chosen,true);
      });

      if(currencyEnabled) {
        currencySelect=document.createElement('select');
        currencySelect.className='currency';
        currencySelect.setAttribute('aria-label','Display currency');
        currencySelect.title='Approximate display conversion only';
        fillCurrencies();
        bar.appendChild(currencySelect);
        currencySelect.addEventListener('change',function(){
          manualCurrency=currencySelect.value;
          currency=manualCurrency;
          put('siteLocale.currency',currency);
          restorePrices();
          updatePrices();
        });
        currencySelect.hidden=true;
      }
    } catch(e) {}
    googleBox=document.createElement('div');
    googleBox.id='site-google-translate-element';
    googleBox.className='notranslate';
    googleBox.setAttribute('aria-hidden','true');
    googleBox.style.cssText='position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden;';
    document.body.appendChild(googleBox);
  }
  var manualLang=get('siteLocale.language'), manualCurrency=get('siteLocale.currency');

  function applyLanguage(target, manual) {
    lang=target;
    if(langSelect) langSelect.value=target;
    if(target===source) {
      if(readCookie()) {
        setCookie(source);
        reloadOnce('restore:'+source);
        if(!manual) return;
      }
      return;
    }
    // A visitor switching a pretranslated page back to another existing version
    // can use that version directly.
    if(source!=='en') {
      var links=document.querySelectorAll('link[rel="alternate"][hreflang]');
      for(var i=0;i<links.length;i++) {
        var h=links[i].getAttribute('hreflang').toLowerCase();
        if(h==='x-default') continue;
        var normalized=h.split('-')[0];
        if(normalized==='zh') normalized=/hant|tw|hk/.test(h)?'zh-TW':'zh-CN';
        if(normalized==='fil') normalized='tl';
        if(normalized===target) {
          setCookie(source);
          location.assign(links[i].href);
          return;
        }
      }
    }
    var wanted='/'+source+'/'+target;
    if(readCookie()!==wanted) {
      setCookie(target);
      // Automatic first visit sets the cookie and reloads only once.
      if(!manual) {
        var key='siteLocale.reload.'+location.pathname;
        if(get(key,sessionStorage)!==wanted && put(key,wanted,sessionStorage)) {
          location.reload();
          return;
        }
      } else {
        location.reload();
        return;
      }
    }
    loadGoogle();
  }

  function reloadOnce(value) {
    try {
      if(sessionStorage.getItem('siteLocale.restore')!==value+location.pathname) {
        sessionStorage.setItem('siteLocale.restore',value+location.pathname);
        location.reload();
      }
    } catch(e) {}
  }

  function loadGoogle() {
    if(googleLoaded) return;
    googleLoaded=true;
    var css=document.createElement('style');
    css.textContent='.goog-te-banner-frame,.goog-te-balloon-frame{display:none!important}html.translated-ltr body,html.translated-rtl body{top:0!important}';
    document.head.appendChild(css);
    window.siteLocaleTranslateInit=function(){
      try {
        new google.translate.TranslateElement({
          pageLanguage:source,
          includedLanguages:Object.keys(languages).join(','),
          autoDisplay:false
        },'site-google-translate-element');
      } catch(e) {}
    };
    var s=document.createElement('script');
    s.src='https://translate.google.com/translate_a/element.js?cb=siteLocaleTranslateInit';
    s.async=true;
    document.body.appendChild(s);
  }

  function fillCurrencies() {
    if(!currencySelect) return;
    var list=['AUD','THB','USD','EUR','GBP','NZD','PHP','JPY','CNY','KRW','VND','IDR','SGD','MYR','INR','CAD','CHF'];
    [base,currency].forEach(function(c){if(c && list.indexOf(c)<0)list.unshift(c);});
    currencySelect.textContent='';
    list.forEach(function(c){
      if(rates && !rates[c] && c!==currency) return;
      var o=document.createElement('option');o.value=c;o.textContent=c;currencySelect.appendChild(o);
    });
    currencySelect.value=currency;
  }

  function loadRates() {
    if(ratesPromise) return ratesPromise;
    var cached=jsonGet('siteLocale.rates.'+base);
    if(cached && cached.rates && Date.now()-cached.time<12*60*60*1000) {
      rates=cached.rates;
      return Promise.resolve(rates);
    }
    ratesPromise=timedJSON('https://open.er-api.com/v6/latest/'+base,5000).then(function(d){
      if(d.result!=='success' || !d.rates) throw new Error('rates unavailable');
      rates=d.rates;
      put('siteLocale.rates.'+base,JSON.stringify({time:Date.now(),rates:rates}));
      return rates;
    }).catch(function(){ratesPromise=null;return null;});
    return ratesPromise;
  }

  var records=[];
  var pricingSelector='[data-convert-price],[data-price],.price,.prices,.plan-price,.price-line,.p-inc,.p-ex,.pricing-price,.product-price,.sqs-money-native,.product-price-value,[class*="price"],[class*="pricing"],[itemprop="price"]';

  function matches(text,parent) {
    if(parent.closest('#site-locale-switcher,.site-currency,.notranslate,[translate="no"],script,style,noscript,textarea,select,option,code,pre,svg,[contenteditable="true"],form[action*="checkout"]')) return [];
    var tagged=parent.closest(pricingSelector);
    var disabled=parent.closest('[data-no-convert]');
    if(disabled) return [];
    var legal=/(^|\/)(privacy|terms|disclaimer)([-.\/]|$)/i.test(location.pathname);
    if(legal && !parent.closest('[data-convert-price]')) return [];
    var re=/(^|[^\w.,$])((?:AU\$|A\$|AUD\s*|US\$|USD\s*|£|GBP\s*|₱|PHP\s*|\$)\s*(\d[\d,]*(?:\.\d{1,2})?)|(\d[\d,]*(?:\.\d{1,2})?)\s+(?:AUD|USD|GBP|PHP))(?![\w]|[.,]\d)/gi;
    var out=[],m;
    while((m=re.exec(text))) {
      var raw=m[2], start=m.index+m[1].length, end=start+raw.length, rest=text.slice(end);
      if(/^\s*(?:million|billion|thousand|m\b|bn\b|k\b)/i.test(rest)) continue;
      var cur=null,num=m[3]||m[4];
      if(/^A\$|^AU\$|^AUD/i.test(raw)||/\sAUD$/i.test(raw)) cur='AUD';
      else if(/^US\$|^USD/i.test(raw)||/\sUSD$/i.test(raw)) cur='USD';
      else if(/^£|^GBP/i.test(raw)||/\sGBP$/i.test(raw)) cur='GBP';
      else if(/^₱|^PHP/i.test(raw)||/\sPHP$/i.test(raw)) cur='PHP';
      else if(raw.charAt(0)==='$') cur=base;
      var recurring=/^\s*(?:\/|per\s+|a\s+)(?:day|hour|hr|month|mo|week|year|yr)\b/i.test(rest);
      var explicit=/^(?:AU\$|A\$|AUD)/i.test(raw)||/\sAUD$/i.test(raw);
      if(!(tagged || recurring || (broad && (explicit || cur===base) && (explicit || /^\s*(?:£|₱|GBP|PHP)/i.test(raw))))) continue;
      var value=Number(num.replace(/,/g,''));
      if(!isFinite(value)) continue;
      out.push({start:start,end:end,raw:raw,value:value,cur:cur});
    }
    return out;
  }

  function textNodes() {
    var nodes=[],walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }
  function hasPrices() {
    return records.length>0 || textNodes().some(function(n){return n.parentElement && /[\d]/.test(n.nodeValue) && matches(n.nodeValue,n.parentElement).length>0;});
  }
  function format(value,c) {
    if(c==='THB') return '฿'+Math.round(value).toLocaleString('en-AU');
    try {
      var digits=(c==='JPY'||c==='KRW'||c==='VND'||c==='IDR'||c==='THB'||value>=100)?0:2;
      return new Intl.NumberFormat('en-AU',{style:'currency',currency:c,minimumFractionDigits:digits,maximumFractionDigits:digits}).format(value);
    }catch(e){return c+' '+value.toFixed(2);}
  }

  var observer=null;
  function convert(textNode,parent) {
    var text=textNode.nodeValue, found=matches(text,parent);
    if(!found.length || !rates || !rates[currency]) return;
    var frag=document.createDocumentFragment(),pos=0,changed=false;
    found.forEach(function(m){
      if(m.cur===currency || !rates[m.cur]) return;
      frag.appendChild(document.createTextNode(text.slice(pos,m.start)));
      var span=document.createElement('span');
      span.className='site-currency notranslate';
      span.setAttribute('translate','no');
      span.textContent='≈ '+format(m.value/rates[m.cur]*rates[currency],currency)+' ('+m.raw+')';
      frag.appendChild(span);
      pos=m.end;changed=true;
    });
    if(!changed)return;
    frag.appendChild(document.createTextNode(text.slice(pos)));
    var wrapper=document.createElement('span');
    wrapper.className='site-currency-wrap';
    // Preserve the original text node inside the wrapper for restoration.
    var original=text;
    while(frag.firstChild)wrapper.appendChild(frag.firstChild);
    parent.replaceChild(wrapper,textNode);
    records.push({wrapper:wrapper,node:textNode,original:original});
  }

  function restorePrices() {
    records.forEach(function(r){
      if(r.wrapper.parentNode) {
        r.node.nodeValue=r.original;
        r.wrapper.parentNode.replaceChild(r.node,r.wrapper);
      }
    });
    records=[];
    if(observer)observer.takeRecords();
  }
  function updatePrices() {
    if(!currencyEnabled)return Promise.resolve();
    var present=hasPrices();
    if(currencySelect)currencySelect.hidden=!present;
    if(!present || currency===base) return Promise.resolve();
    return loadRates().then(function(){
      if(!rates)return;
      fillCurrencies();
      textNodes().forEach(function(n){
        var p=n.parentElement;
        if(p && !p.closest('.site-currency-wrap') && /\d/.test(n.nodeValue))convert(n,p);
      });
      if(observer)observer.takeRecords();
    });
  }

  function shopifyCurrencyPicker() {
    if(!shopify)return;
    var countries=cfg.countries ? null : null;
  }

  function start() {
    // Respect an existing saved choice immediately for the initial control.
    if(validLang(manualLang))lang=manualLang;
    makeUI();

    var initialCountryPromise=manualLang && manualCurrency && (!currencyEnabled || currencyEnabled)
      ? Promise.resolve(null) : locate();

    initialCountryPromise.catch(function(){return browserLocale();}).then(function(loc){
      var automaticLang=loc ? (loc.country ? (langMap[loc.country]||'en') : (loc.lang||'en')) : 'en';
      var desired=validLang(manualLang)?manualLang:automaticLang;

      // If a visitor opens a pretranslated URL deliberately, keep that version
      // unless they have saved a different choice.
      if(!manualLang && source!=='en') desired=source;

      if(manualCurrency && /^[A-Z]{3}$/.test(manualCurrency))currency=manualCurrency;
      else currency=loc && loc.country ? (curMap[loc.country]||base) : base;
      fillCurrencies();

      if(shopify) addShopifyPicker(loc);

      var currencyWork=Promise.resolve();
      try {currencyWork=updatePrices();}catch(e){}
      // Give conversion a moment so translation sees the final text.
      var timeout=new Promise(function(r){setTimeout(r,1200);});
      Promise.race([currencyWork,timeout]).catch(function(){}).then(function(){
        try {applyLanguage(desired,false);}catch(e){}
      });

      if(currencyEnabled) {
        var timer=null;
        observer=new MutationObserver(function(ms){
          var relevant=ms.some(function(m){
            var t=m.target.nodeType===1?m.target:m.target.parentElement;
            return t && !t.closest('#site-locale-switcher,.site-currency-wrap,#site-google-translate-element') && m.addedNodes.length;
          });
          if(!relevant)return;
          clearTimeout(timer);
          timer=setTimeout(function(){try{updatePrices();}catch(e){}},500);
        });
        observer.observe(document.body,{childList:true,subtree:true});
      }
    }).catch(function(){});
  }

  function addShopifyPicker(loc) {
    var el=document.getElementById('site-shopify-countries');
    var data=[];
    try {data=el?JSON.parse(el.textContent):[];}catch(e){}
    if(!data.length)return;
    var bar=root.querySelector('.bar');
    if(!bar)return;
    var form=document.createElement('form');
    form.method='post';
    form.action=(window.Shopify && Shopify.routes && Shopify.routes.root || '/')+'localization';
    form.style.cssText='display:block;margin:0;padding:0;';
    var select=document.createElement('select');
    select.setAttribute('aria-label','Country and currency');
    select.name='country_code';
    select.style.cssText='max-width:150px;border-left:1px solid #ddd;';
    var active=(window.Shopify && Shopify.country)||'';
    data.forEach(function(c){
      var o=document.createElement('option');o.value=c.code;o.textContent=c.name+' ('+c.currency+')';
      if(c.code===active)o.selected=true;
      select.appendChild(o);
    });
    form.appendChild(select);
    var ret=document.createElement('input');ret.type='hidden';ret.name='return_to';ret.value=location.pathname+location.search;form.appendChild(ret);
    var chosen=get('siteLocale.shopifyCountry');
    select.addEventListener('change',function(){put('siteLocale.shopifyCountry',select.value);form.submit();});
    bar.appendChild(form);

    // Shopify normally detects country itself. Align a first visit with the
    // country already detected above, at most once per browser session.
    var target=chosen || (loc && loc.country);
    var available=data.some(function(c){return c.code===target;});
    if(available && target!==active && data.length>1 && !location.pathname.match(/\/(cart|checkouts?)(\/|$)/)) {
      if(!get('siteLocale.shopifyCountrySynced',sessionStorage)) {
        if(put('siteLocale.shopifyCountrySynced','1',sessionStorage)) {
          select.value=target;
          // Avoid competing with the translation reload: translate first.
          var desiredLang=validLang(manualLang)?manualLang:(loc&&loc.country?(langMap[loc.country]||'en'):'en');
          var wanted=desiredLang===source?'':'/'+source+'/'+desiredLang;
          if(readCookie()===wanted) {
            form.submit();
          } else {
            try{sessionStorage.removeItem('siteLocale.shopifyCountrySynced');}catch(e){}
          }
        }
      }
    }
  }

  function schedule() {
    function run() {
      if(window.requestIdleCallback)window.requestIdleCallback(start,{timeout:1500});
      else setTimeout(start,0);
    }
    if(document.readyState==='complete')run();
    else window.addEventListener('load',run,{once:true});
  }
  schedule();
})();
