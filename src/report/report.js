import { getReports, formatReportCsv } from '../shared/storage.js';

let currentReport = null;
let statusFilter = 'all';
let searchQuery = '';

function formatDuration(startMs, endMs) {
  if (!startMs || !endMs) return '-';
  const totalSec = Math.max(0, Math.round((endMs - startMs) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins}m ${secs}d` : `${secs} detik`;
}

function renderTable() {
  const tbody = document.getElementById('reportTableBody');
  tbody.innerHTML = '';

  const rows = (currentReport?.results || []).filter((r) => {
    if (statusFilter === 'success' && !r.success) return false;
    if (statusFilter === 'failed' && r.success) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const hay = `${r.username || ''} ${r.display_name || ''} ${r.reason || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (rows.length === 0) {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td colspan="6" style="text-align:center;color:#94a3b8;">Tidak ada data yang cocok.</td>';
    tbody.appendChild(tr);
    return;
  }

  rows.forEach((r, idx) => {
    const tr = document.createElement('tr');
    const timeStr = r.timestamp ? new Date(r.timestamp).toLocaleTimeString('id-ID') : '-';
    tr.innerHTML = `
      <td>${idx + 1}</td>
      <td>${r.username ? '@' + r.username.replace(/^@/, '') : '-'}</td>
      <td>${r.display_name || '-'}</td>
      <td><span class="${r.success ? 'badge-ok' : 'badge-fail'}">${r.success ? 'BERHASIL' : 'GAGAL'}</span></td>
      <td>${r.reason || '-'}</td>
      <td>${timeStr}</td>
    `;
    tbody.appendChild(tr);
  });
}

async function init() {
  const params = new URLSearchParams(window.location.search);
  const reportId = params.get('id');
  const reports = await getReports();
  currentReport = reports.find((r) => r.id === reportId) || reports[0];

  if (!currentReport) {
    document.getElementById('reportMeta').textContent = 'Laporan tidak ditemukan.';
    return;
  }

  const rate =
    currentReport.totalTarget > 0
      ? Math.round((currentReport.sentCount / currentReport.totalTarget) * 100)
      : 0;

  document.getElementById('reportTitle').textContent = `Laporan: ${currentReport.templateName || 'Broadcast Affiliate'}`;
  document.getElementById('reportMeta').textContent = `Status: ${currentReport.status} • Delivery Rate: ${rate}%`;
  document.getElementById('valStartTime').textContent = currentReport.startedAt
    ? new Date(currentReport.startedAt).toLocaleString('id-ID')
    : '-';
  document.getElementById('valEndTime').textContent = currentReport.endedAt
    ? new Date(currentReport.endedAt).toLocaleString('id-ID')
    : '-';
  document.getElementById('valDuration').textContent = formatDuration(
    currentReport.startedAt,
    currentReport.endedAt
  );
  document.getElementById('valTotalTarget').textContent = String(currentReport.totalTarget || 0);
  document.getElementById('valSentCount').textContent = String(currentReport.sentCount || 0);
  document.getElementById('valFailedCount').textContent = String(currentReport.failedCount || 0);

  document.getElementById('searchInput').addEventListener('input', (e) => {
    searchQuery = e.target.value.trim();
    renderTable();
  });

  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-pressed', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
      statusFilter = btn.dataset.filter;
      renderTable();
    });
  });

  document.getElementById('btnDownloadCsv').addEventListener('click', () => {
    const csv = formatReportCsv(currentReport);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `affscaler-report-${currentReport.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });

  renderTable();
}

init();
