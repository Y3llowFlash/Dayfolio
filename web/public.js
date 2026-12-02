(() => {
  const energy = document.getElementById('energy');
  if (!energy) return;
  const labels = ['Depleted','Low','Steady','Energized','Full'];
  function update() {
    const level = Number(energy.value);
    const minutes = Math.floor(120 * (5 + level) / 10);
    document.getElementById('energy-name').value = labels[level-1] + ' · ' + level + ' of 5';
    document.getElementById('capacity').value = Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + minutes % 60 + 'm' : '');
    energy.setAttribute('aria-valuetext', labels[level-1] + ', ' + level + ' of 5');
  }
  energy.addEventListener('input',update);
  update();
})();
