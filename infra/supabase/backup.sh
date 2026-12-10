#!/usr/bin/env bash
# Backup diário do banco e dos arquivos. Roda no serviço "backup" do compose.
# Faz um ao iniciar e depois todos os dias às 06:00 UTC (03:00 em Brasília).
# Os arquivos ficam no volume "db-backups" por BACKUP_DIAS dias.
#
# Atenção: é uma cópia NO MESMO servidor. Ela não protege contra a perda do disco.
set -uo pipefail

DIR=/backups
DIAS="${BACKUP_DIAS:-14}"
HORA_UTC=6
umask 077

fazer() {
  local ts tmp
  ts="$(date -u +%Y-%m-%d_%H%M)"
  tmp="$DIR/.parcial"
  # pg_restore -f /dev/null lê o arquivo inteiro: detecta cópia truncada ou corrompida
  if pg_dump -h db -U supabase_admin -d postgres -Fc -f "$tmp" && pg_restore -f /dev/null "$tmp"; then
    mv "$tmp" "$DIR/banco-$ts.dump"
    echo "BACKUP OK banco-$ts.dump $(du -h "$DIR/banco-$ts.dump" | cut -f1)"
  else
    rm -f "$tmp"
    echo "BACKUP FALHOU (banco) $ts"
    return 1
  fi
  if tar -czf "$tmp" -C /storage . ; then
    mv "$tmp" "$DIR/arquivos-$ts.tar.gz"
    echo "BACKUP OK arquivos-$ts.tar.gz $(du -h "$DIR/arquivos-$ts.tar.gz" | cut -f1)"
  else
    rm -f "$tmp"
    echo "BACKUP FALHOU (arquivos) $ts"
    return 1
  fi
  # Só apaga os antigos depois que o novo deu certo
  find "$DIR" -type f \( -name 'banco-*.dump' -o -name 'arquivos-*.tar.gz' \) -mtime +"$DIAS" -delete
  echo "Guardados: $(ls "$DIR"/banco-*.dump | wc -l) backups do banco"
}

fazer
while true; do
  agora="$(date -u +%s)"
  alvo=$(( ( (agora - HORA_UTC * 3600) / 86400 + 1 ) * 86400 + HORA_UTC * 3600 ))
  sleep $(( alvo - agora ))
  fazer
done
