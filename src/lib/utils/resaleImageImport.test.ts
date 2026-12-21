import { describe, it, expect } from "vitest";
import { parseDrawing } from "./resaleImageImport";

const drawing = `<xdr:wsDr>
<xdr:twoCellAnchor><xdr:from><xdr:col>8</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>9</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>9</xdr:col><xdr:row>10</xdr:row></xdr:to><xdr:pic><xdr:blipFill><a:blip r:embed="rId1"/></xdr:blipFill></xdr:pic></xdr:twoCellAnchor>
<xdr:oneCellAnchor><xdr:from><xdr:col>9</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>9</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:pic><xdr:blipFill><a:blip r:embed="rId2"/></xdr:blipFill></xdr:pic></xdr:oneCellAnchor>
</xdr:wsDr>`;
const rels = `<Relationships><Relationship Id="rId1" Type="x/image" Target="../media/image1.jpg"/><Relationship Id="rId2" Target="../media/image164.jpeg" Type="x/image"/></Relationships>`;

describe("parseDrawing", () => {
  it("อ่านตำแหน่งแถว/คอลัมน์และชื่อไฟล์รูปของแต่ละรูป", () => {
    expect(parseDrawing(drawing, rels)).toEqual([
      { col: 8, row: 9, media: "image1.jpg" },
      { col: 9, row: 9, media: "image164.jpeg" },
    ]);
  });
  it("ข้ามรูปที่หาไฟล์ไม่เจอ", () => {
    expect(parseDrawing(drawing, `<Relationships><Relationship Id="rId1" Target="../media/a.png"/></Relationships>`)).toEqual([{ col: 8, row: 9, media: "a.png" }]);
  });
});
