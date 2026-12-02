(() => {
  const slider = document.getElementById('energy');
  const actions = [[85,'Ink two illustrations'],[50,'Sort the specimen notes'],[25,'Choose paper for the proof'],[15,'Thank the seed donors']];
  function update() {
    const percent = Number(slider.value);
    const label = ['Rest','Low','Balanced','Energized','Full'][Math.max(0,Math.ceil(percent / 20) - 1)];
    document.getElementById('energy-name').value = label + ' · ' + percent + '%';
    document.getElementById('threshold').value = percent + '%';
    document.getElementById('capacity').value = actions.find(([minimum]) => minimum <= percent)?.[1] ?? 'Leave room for rest';
    slider.setAttribute('aria-valuetext', percent + '%, ' + label);
  }
  slider.addEventListener('input',update);
  update();
})();
