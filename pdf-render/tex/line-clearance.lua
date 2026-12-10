-- Inspect justified LuaTeX-ja lines, including paragraph joins.
-- Coordinates are relative to each line's baseline, in scaled TeX points.
local attr = assert(luatexbase.attributes.ReferenceInk)
local glyph, hlist, vlist = node.id("glyph"), node.id("hlist"), node.id("vlist")
local glue, kern, rule = node.id("glue"), node.id("kern"), node.id("rule")
local bp = 65536 * 72.27 / 72
local out = assert(io.open("clearance.tsv", "w"))
local pages = assert(io.open("clearance-pages.tsv", "w"))
local targets = {}
if os.getenv("ASTRAJLPT_APPLY_CLEARANCE") == "1" then
  for row in io.lines("clearance-targets.tsv") do
    local key,value = row:match("^(%x+)\t(%d+)$")
    targets[assert(key)] = tonumber(value)
  end
end
local function walk(box, x, y, visit)
  local vertical = box.id == vlist
  if vertical then y = y - box.height end
  for n in node.traverse(box.list) do
    local id, advance = n.id, 0
    if id == glue then advance = node.effective_glue(n,box)
    elseif id == kern then advance = n.kern
    elseif id == hlist or id == vlist then
      if node.has_attribute(n,attr)==4 and not vertical then visit(n,x,y+n.shift) end
      if vertical then walk(n, x+n.shift, y+n.height, visit)
      else walk(n, x, y+n.shift, visit) end
      advance = vertical and n.height+n.depth or n.width
    elseif id == glyph then
      visit(n, x+n.xoffset, y-n.yoffset)
      advance = n.width
    elseif id == rule then advance = vertical and n.height+n.depth or n.width end
    if vertical then y = y+advance else x=x+advance end
  end
end

local function item(n,x,y)
  local f = font.getfont(n.font)
  return table.concat({node.has_attribute(n,attr) or 0, n.char, math.floor(x+.5), math.floor(y+.5),
    f.size, f.characters[n.char].index or -1, f.filename or "?"}, "\t")
end
-- Keep only ordinary lines. Do not project a nested table or a framed passage
-- onto the next line of its parent. Tags 1/2/3/4 mean note/anchor/explicit
-- reserve/note container. Measure the container including Japanese font metrics.
local function measure(line)
  if line.depth > 16*bp or line.height > 22*bp then return end
  local labels, raised, note_depth = {}, {}, 0
  walk(line,line.shift,0,function(n,x,y)
    local kind = node.has_attribute(n,attr)
    if kind==4 then
      note_depth=math.max(note_depth,y+n.depth)
    elseif kind and y>0 then
      labels[#labels+1]="A\t"..item(n,x,y)
    elseif y < -4*bp then raised[#raised+1]="B\t"..item(n,x,y) end
  end)
  return {labels=labels, raised=raised, depth=line.depth, height=line.height,
          note_depth=math.floor(note_depth+.5)}
end

local function resolve(a,b,g,bw,line)
  if #a.labels==0 or #b.raised==0 then return end
  local dimensions = a.depth + b.height
  local original = dimensions + g.width
  -- Also guards against a stale previous line across a box or page boundary.
  if g.subtype==2 and math.abs(original-bw)>1 then return end
  if g.subtype==1 and (dimensions<=bw-tex.lineskiplimit or g.width~=tex.lineskip.width) then return end
  local data = table.concat({bw,original,a.depth,b.height,g.subtype,a.note_depth},"\t").."\n"
    ..table.concat(a.labels,"\n").."\n"..table.concat(b.raised,"\n").."\n"
  local key = md5.sumhexa(data)
  out:write("PAIR\t",key,"\t",data)
  if original>bw and a.note_depth>0 then
    -- Report only boxes that actually ship. A measured trial minipage can
    -- be discarded or moved to the following page by the question fitter.
    local probe = node.new("whatsit","late_lua")
    probe.data = function() pages:write(key,"\t",status.total_pages+1,"\n") end
    line.list = node.insert_after(line.list,node.tail(line.list),probe)
  end
  if targets[key] then
    -- The result is an explicit gap. Leave no automatic lineskip for the
    -- LuaTeX-ja paragraph filter to recompute from the full line boxes.
    g.subtype = 0
    g.width = targets[key]-dimensions
  end
end

-- The leading interline glue of a new paragraph belongs to the new list.
-- Remember measurements only, never node pointers into a shipped page.
local previous = {}
luatexbase.add_to_callback("post_linebreak_filter",function(head)
  local nest = tex.nest.top
  local bw = tex.baselineskip.width
  local level, owner = tex.nest.ptr, node.direct.todirect(nest.head)
  local last = previous[level]
  local upper = last and last.owner==owner and last.line
  previous[level]=nil
  if bw < 15*bp or bw > 36*bp or tex.lineskiplimit < -100*bp then return true end
  for line in node.traverse_id(hlist,head) do
    local lower = line.subtype==1 and measure(line)
    local g = line.prev
    if lower and upper and g and g.id==glue and (g.subtype==1 or g.subtype==2) then
      resolve(upper,lower,g,bw,line)
    end
    upper = lower
  end
  if upper and #upper.labels>0 then previous[level]={owner=owner,line=upper} end
  return true
end,"astra.reference_clearance",10001)
