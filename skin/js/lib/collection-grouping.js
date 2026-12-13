/* Preview grouping: use metadata only. No external data and no local exceptions. */
const CollectionGrouping = (() => {
  const clean = value => String(value || '').trim().replace(/\s+/g, ' ').normalize('NFC');
  const searchText = value => clean(value).toLowerCase();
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
          search:searchText([entry.artist,entry.title,entry.date,entry.edition].join(' ')), recordings:[]});
      }
      const group=groups.get(entry.key);
      group.handles.push(row.handle);
      group.recordings.push(searchText([row.title,row.performer,row.composer].filter(Boolean).join(' ')));
    }
    return [...groups.values()];
  }
  // Album fields can satisfy terms. All remaining terms must belong to
  // one recording; credits on different tracks cannot form a match.
  function matches(group,terms) {
    const remaining=terms.filter(term=>!group.search.includes(term));
    return !remaining.length || group.recordings.some(text=>remaining.every(term=>text.includes(term)));
  }
  return {classify,build,matches,searchText};
})();
