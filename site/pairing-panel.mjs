export const pairingPanelScript = `
const result = document.querySelector('#resultado');
const code = document.querySelector('#codigo');
const buttons = document.querySelectorAll('[data-pair-action]');
for (const button of buttons) {
  button.addEventListener('click', async () => {
    const action = button.dataset.pairAction;
    code.hidden = true;
    code.value = '';
    result.textContent = '';
    for (const control of buttons) control.disabled = true;
    try {
      const response = await fetch('/api/bridge/v1/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      if (!response.ok) throw new Error(response.status);
      if (action === 'issue') {
        const payload = await response.json();
        code.value = payload.code;
        code.hidden = false;
        code.focus();
        code.select();
        result.textContent = 'Código de uso único válido por 5 minutos.';
      } else {
        result.textContent = 'Pareamento e código revogados.';
        const status = document.querySelector('#extensao');
        status.textContent = 'Desconectada';
        status.className = 'disconnected';
      }
    } catch (error) {
      result.textContent = error.message === '429' ? 'Limite temporário. Aguarde um minuto.' : 'Não foi possível concluir a operação.';
    } finally {
      for (const control of buttons) control.disabled = false;
    }
  });
}
`;
