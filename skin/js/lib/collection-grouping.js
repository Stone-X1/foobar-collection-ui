/* Preview grouping: use metadata only. No external data and no local exceptions. */
const CollectionGrouping = (() => {
  const clean = value => String(value || '').trim().replace(/\s+/g, ' ').normalize('NFC');
  function classify(row) {
    const title=clean(row.album)||'Unknown album', artist=clean(row.artist)||'Unknown artist';
    const raw=clean(row.date), date=/^\d{4}(0[1-9]|1[0-2])$/.test(raw)?raw.slice(0,4)+'-'+raw.slice(4):raw;
    const edition=clean(row.edition);
    const key=JSON.stringify([artist,title.toLowerCase(),date,edition]);
    return {key,title,artist,date,edition,source:'',quality:0,extra:[]};
  }
  function build(rows) {
    const groups=new Map();
    for (const row of rows) {
      const entry=classify(row);
      if (!groups.has(entry.key)) {
        groups.set(entry.key,{...entry,handles:[],variants:[],pathKey:entry.key,
          search:[entry.artist,entry.title,entry.date,entry.edition].join(' ').toLowerCase()});
      }
      groups.get(entry.key).handles.push(row.handle);
    }
    return [...groups.values()];
  }
  return {classify,build};
})();
