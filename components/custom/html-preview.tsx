import { memo, useMemo } from 'react';

/**
 * Sandboxed without `allow-same-origin`, so the generated page cannot reach
 * the host app (DOM, cookies, storage) while scripts still run normally.
 */
const IFRAME_SANDBOX =
  'allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads';

/**
 * Storage APIs throw in an opaque-origin sandbox. Generated games commonly
 * save high scores to localStorage, so provide an in-memory fallback.
 */
const STORAGE_SHIM = `<script>(function(){function m(){var d={};return{getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[String(k)]=String(v)},removeItem:function(k){delete d[String(k)]},clear:function(){d={}},key:function(i){var k=Object.keys(d);return i<k.length?k[i]:null},get length(){return Object.keys(d).length}}}['localStorage','sessionStorage'].forEach(function(n){try{var s=window[n];s.setItem('__t','1');s.removeItem('__t')}catch(e){try{Object.defineProperty(window,n,{value:m(),configurable:true})}catch(_){}}})})();</script>`;

function withSandboxShims(html: string) {
  // Insert as early as possible without breaking the doctype (quirks mode).
  const anchor =
    /<head(\s[^>]*)?>/i.exec(html) ??
    /<html(\s[^>]*)?>/i.exec(html) ??
    /<!doctype[^>]*>/i.exec(html);

  if (!anchor) return STORAGE_SHIM + html;
  const index = anchor.index + anchor[0].length;
  return html.slice(0, index) + STORAGE_SHIM + html.slice(index);
}

// Thumbnails run only self-contained scripts. They cannot request external
// resources, open popups, or access the parent page's storage.
const previewPolicy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'">`;

function HtmlPreview({ html, title, thumbnail = false }: { html: string; title: string; thumbnail?: boolean | 'home' }) {
  const srcDoc = useMemo(() => {
    // The home carousel shows unrelated chats. Only a deliberately opened
    // chat should run its generated JavaScript.
    if (thumbnail === 'home') {
      const policy = previewPolicy.replace("script-src 'unsafe-inline'", "script-src 'none'");
      return html.replace(/^(\s*<!doctype[^>]*>)?/i, '$&' + policy);
    }
    const source = withSandboxShims(html);
    return thumbnail ? source.replace(/^(\s*<!doctype[^>]*>)?/i, '$&' + previewPolicy) : source;
  }, [html, thumbnail]);

  return (
    <iframe
      title={title}
      srcDoc={srcDoc}
      sandbox={thumbnail === 'home' ? '' : thumbnail ? 'allow-scripts' : IFRAME_SANDBOX}
      allow={thumbnail ? undefined : 'fullscreen; clipboard-write; autoplay'}
      tabIndex={thumbnail ? -1 : undefined}
      loading={thumbnail === true ? 'lazy' : 'eager'}
      className={thumbnail === 'home'
        ? 'pointer-events-none block h-[400%] w-[400%] origin-top-left scale-[0.25] border-0 bg-white'
        : thumbnail
        ? 'pointer-events-none block h-[200%] w-[200%] origin-top-left scale-50 border-0 bg-white'
        : 'block size-full border-0 bg-white'}
    />
  );
}

export default memo(HtmlPreview);
