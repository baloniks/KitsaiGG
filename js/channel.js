(function(){
  var CHANNEL_URL = 'https://t.me/KitsaiGG';
  var KEY = 'kitsaigg_channel_prompt_seen';
  var overlay = document.getElementById('subOverlay');
  if (!overlay) return;

  var seen = false;
  try { seen = localStorage.getItem(KEY) === '1'; } catch (e) {}
  if (seen) return;

  function markSeen(){ try { localStorage.setItem(KEY, '1'); } catch (e) {} }
  function close(){ overlay.classList.remove('show'); }

  document.getElementById('subJoin').addEventListener('click', function(){
    markSeen(); close();
    if (typeof openExternalLink === 'function') openExternalLink(CHANNEL_URL);
    else window.location.assign(CHANNEL_URL);
  });
  document.getElementById('subSkip').addEventListener('click', function(){
    markSeen(); close();
  });

  if(document.documentElement.classList.contains('web')) setTimeout(function(){ overlay.classList.add('show'); }, 7000);
  else overlay.classList.add('show');
})();
