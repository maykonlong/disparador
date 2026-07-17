const { execSync } = require('child_process');

const port = process.argv[2] || 3000;

console.log(`[Port Killer] Buscando processos na porta ${port}...`);

try {
  if (process.platform === 'win32') {
    let output = '';
    try {
      output = execSync(`netstat -ano | findstr :${port}`, { encoding: 'utf8' });
    } catch (e) {
      // execSync throws when findstr finds nothing
    }

    if (!output || !output.trim()) {
      console.log(`[Port Killer] Nenhum processo rodando na porta ${port}.`);
      process.exit(0);
    }
    
    const lines = output.split('\n');
    const pids = new Set();
    
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 5) {
        const localAddress = parts[1];
        const pid = parts[parts.length - 1];
        if (localAddress.endsWith(`:${port}`) && pid && pid !== '0' && /^\d+$/.test(pid)) {
          pids.add(parseInt(pid, 10));
        }
      }
    }
    
    if (pids.size === 0) {
      console.log(`[Port Killer] Nenhum processo ativo identificado para a porta ${port}.`);
      process.exit(0);
    }
    
    for (const pid of pids) {
      if (pid === process.pid) continue;
      console.log(`[Port Killer] Matando processo PID ${pid} na porta ${port}...`);
      try {
        execSync(`taskkill /F /PID ${pid}`);
        console.log(`[Port Killer] Processo ${pid} finalizado com sucesso.`);
      } catch (err) {
        console.warn(`[Port Killer] Falha ao finalizar PID ${pid}: ${err.message}`);
      }
    }
  } else {
    try {
      const output = execSync(`lsof -t -i:${port}`, { encoding: 'utf8' });
      if (output && output.trim()) {
        const pids = output.trim().split('\n').map(p => parseInt(p, 10)).filter(p => !isNaN(p) && p !== process.pid);
        for (const pid of pids) {
          console.log(`[Port Killer] Matando processo PID ${pid} na porta ${port}...`);
          execSync(`kill -9 ${pid}`);
          console.log(`[Port Killer] Processo ${pid} finalizado.`);
        }
      } else {
        console.log(`[Port Killer] Nenhum processo rodando na porta ${port}.`);
      }
    } catch (e) {
      console.log(`[Port Killer] Nenhum processo rodando na porta ${port}.`);
    }
  }
} catch (error) {
  console.log(`[Port Killer] Execução terminada: ${error.message}`);
}
