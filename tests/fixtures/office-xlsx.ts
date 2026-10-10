// Synthetic Office save metadata, with no user document IDs, paths or contacts.
export function withFilterMetadata(
  source: Record<string, string>,
  column = "G",
  lastRow = 2,
) {
  const parts = { ...source };
  parts["xl/workbook.xml"] = parts["xl/workbook.xml"].replace(
    "</workbook>",
    `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">'Malumotlar'!$A$1:$${column}$${lastRow}</definedName></definedNames></workbook>`,
  );
  return parts;
}
export function withOfficeMetadata(source: Record<string, string>) {
  const parts = { ...source };
  const office =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
  const metadata = `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:x15="http://schemas.microsoft.com/office/spreadsheetml/2010/11/ac"><mc:Choice Requires="x15"><x15:absPath url="/synthetic/unused/"/></mc:Choice></mc:AlternateContent><xr:revisionPtr xmlns:xr="http://schemas.microsoft.com/office/spreadsheetml/2014/revision" xmlns:xr6="http://schemas.microsoft.com/office/spreadsheetml/2016/revision6" xmlns:xr10="http://schemas.microsoft.com/office/spreadsheetml/2016/revision10" revIDLastSave="0" documentId="synthetic-document" xr6:coauthVersionLast="0" xr6:coauthVersionMax="0" xr10:uidLastSave="synthetic-revision"/>`;
  parts["xl/workbook.xml"] = parts["xl/workbook.xml"].replace(
    "<sheets>",
    metadata + "<sheets>",
  );
  const extensions = `<extLst><ext uri="{EB79DEF2-80B8-43e5-95BD-54CBDDF9020C}"><x14:slicerStyles xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main" defaultSlicerStyle="SlicerStyleLight1"/></ext><ext uri="{9260A510-F301-46a8-8635-F512D64BE5F5}"><x15:timelineStyles xmlns:x15="http://schemas.microsoft.com/office/spreadsheetml/2010/11/main" defaultTimelineStyle="TimeSlicerStyleLight1"/></ext></extLst>`;
  parts["xl/styles.xml"] = parts["xl/styles.xml"].replace(
    "</styleSheet>",
    extensions + "</styleSheet>",
  );
  parts["xl/theme/theme1.xml"] =
    `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Synthetic theme"><a:themeElements/><a:extLst><a:ext uri="{05A4C25C-085E-4340-85A3-A5531E510DB2}"><thm15:themeFamily xmlns:thm15="http://schemas.microsoft.com/office/thememl/2012/main" name="Synthetic family" id="synthetic-family" vid="synthetic-version"/></a:ext></a:extLst></a:theme>`;
  parts["[Content_Types].xml"] = parts["[Content_Types].xml"].replace(
    "</Types>",
    '<Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/></Types>',
  );
  parts["xl/_rels/workbook.xml.rels"] = parts[
    "xl/_rels/workbook.xml.rels"
  ].replace(
    "</Relationships>",
    `<Relationship Id="rId5" Type="${office}theme" Target="theme/theme1.xml"/></Relationships>`,
  );
  return parts;
}
