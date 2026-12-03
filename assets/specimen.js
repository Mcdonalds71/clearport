const sources = {
  invoice:['MF20260051904 · Invoice line 02','Cold-rolled steel coils','Commercial invoice declaration · HS 7209.25.00.00'],
  packing:['Packing list · Gross weight','81,200 kg','Declared package weight for the steel coil consignment.'],
  bill:['MSCU77291038 · Gross weight','84,600 kg','Carrier entry exceeds the packing list by 3,400 kg.']
};
const buttons = document.querySelectorAll('[data-source]');
for (const button of buttons) {
  button.addEventListener('click', () => {
    for (const item of buttons) item.setAttribute('aria-pressed',String(item === button));
    const [reference,value,description] = sources[button.dataset.source];
    document.getElementById('source-ref').textContent = reference;
    document.getElementById('source-value').textContent = value;
    document.getElementById('source-desc').textContent = description;
  });
}
