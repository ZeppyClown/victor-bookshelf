(function () {
  'use strict';
  const Town = window.Town = window.Town || {};
  let current;
  function create(state, container, onPick) {
    const canvas = document.createElement('canvas'); canvas.setAttribute('aria-label', 'Town minimap'); canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:manipulation'; container.appendChild(canvas);
    const ctx = canvas.getContext('2d'); let transform;
    function dimensions() {
      const rect = canvas.getBoundingClientRect(), w = rect.width || 180, h = rect.height || 130, dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) { canvas.width = Math.round(w*dpr); canvas.height = Math.round(h*dpr); }
      ctx.setTransform(dpr,0,0,dpr,0,0);
      const gw = state.scene.gridW || 40, gh = state.scene.gridH || 40, scale = Math.min((w-16)/(gw+gh), (h-16)/((gw+gh)/2));
      transform = { w,h,scale, ox:w/2-(gw-gh)*scale/2, oy:(h-(gw+gh)*scale/2)/2 };
    }
    function project(x,y) { const t=transform; return { x:t.ox+(x-y)*t.scale, y:t.oy+(x+y)*t.scale/2 }; }
    function inverse(x,y) { const t=transform, a=(x-t.ox)/t.scale, b=(y-t.oy)*2/t.scale; return {x:(a+b)/2,y:(b-a)/2}; }
    function draw() {
      if (container.hidden) return;
      dimensions(); const t=transform, scene=state.scene, gw=scene.gridW || 40, gh=scene.gridH || 40;
      ctx.clearRect(0,0,t.w,t.h); ctx.fillStyle='#23211f'; ctx.fillRect(0,0,t.w,t.h);
      ctx.beginPath(); [[0,0],[gw,0],[gw,gh],[0,gh]].forEach((v,i) => { const p=project(v[0],v[1]); if(i) ctx.lineTo(p.x,p.y); else ctx.moveTo(p.x,p.y); }); ctx.closePath(); ctx.fillStyle='#54483a'; ctx.fill(); ctx.strokeStyle='#b08d57'; ctx.stroke();
      ctx.fillStyle='#8a7560'; scene.streets.forEach(s => { const p=project(s.gridX+.5,s.gridY+.5); ctx.fillRect(p.x-1,p.y-1,2,2); });
      scene.drawables.filter(d => d.kind==='building').forEach(d => { const p=project(d.gridX+(d.footprintW||1)/2,d.gridY+(d.footprintH||1)/2), r=d.landmark?3:2; ctx.fillStyle=d.buildingId===state.selected?'#f2e6c9':'#b08d57'; ctx.fillRect(p.x-r,p.y-r,r*2,r*2); });
      const c = state.camera;
      const corner = (x, y) => {
        const w = c.screenToWorld(x, y), g = Town.iso.worldToGrid(w.x, w.y);
        return project(g.x, g.y);
      };
      const top = corner(0, 0), bottom = corner(c.viewW, c.viewH);
      // The view can extend past the board at low zoom. Shade its intersection with the board.
      ctx.save();
      ctx.clip();
      ctx.fillStyle = 'rgba(242,230,201,.16)';
      ctx.strokeStyle = '#f2e6c9';
      ctx.fillRect(top.x, top.y, bottom.x - top.x, bottom.y - top.y);
      ctx.strokeRect(top.x, top.y, bottom.x - top.x, bottom.y - top.y);
      ctx.restore();
    }
    canvas.addEventListener('click', e => {
      dimensions(); const r=canvas.getBoundingClientRect(), x=e.clientX-r.left, y=e.clientY-r.top; let best=null, distance=8;
      state.scene.drawables.forEach(d => { if(d.kind!=='building'||!d.buildingId) return; const p=project(d.gridX+(d.footprintW||1)/2,d.gridY+(d.footprintH||1)/2), n=Math.hypot(x-p.x,y-p.y); if(n<distance) { distance=n; best=d; } });
      if(best) onPick(best.buildingId); else { const g=inverse(x,y), w=Town.iso.gridToWorld(g.x,g.y); state.camera.flyTo(w.x,w.y,state.camera.zoom,{}); state.dirty=true; }
    });
    const api = { draw, toggle(force) { const show = typeof force==='boolean' ? force : container.hidden; container.hidden=!show; if(show) draw(); return show; } }; current=api; return api;
  }
  Town.minimap = { create, toggle(force) { if(current) return current.toggle(force); } };
}());
