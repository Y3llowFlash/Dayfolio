(() => {
  const slider = document.getElementById('energy');
  const actions = [
    [85,'Ink two field guide illustrations','45 min · Studio'],
    [50,'Sort the specimen notes','20 min · Learning'],
    [25,'Choose paper for the proof','20 min · Studio'],
    [15,'Thank the seed donors','10 min · Community']
  ];
  function update() {
    const percent = Number(slider.value);
    const label = ['Rest','Low','Balanced','Energized','Full'][Math.max(0,Math.ceil(percent / 20) - 1)];
    document.getElementById('energy-name').value = label + ' · ' + percent + '%';
    const action = actions.find(([minimum]) => minimum <= percent);
    document.getElementById('capacity').value = action?.[1] ?? 'Leave room for rest';
    document.getElementById('example-time').value = action?.[2] ?? 'No flexible work suggested';
    for (const link of document.querySelectorAll('[data-demo-entry]')) link.hash = 'energy=' + percent;
    slider.setAttribute('aria-valuetext', percent + '%, ' + label);
  }
  slider.addEventListener('input',update);
  update();
})();
