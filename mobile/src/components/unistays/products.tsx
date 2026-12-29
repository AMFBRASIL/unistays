import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Camera, Check, ChevronLeft, ChevronRight, FileCode2, FileText, Image as ImageIcon, LoaderCircle, Minus, Package, Plus, Search, Sparkles, Tag, Trash2, Wand2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { absoluteUrl } from '@/lib/api';
import { money } from './data';
import { appApi } from './live';
import { Empty, ErrorState, Loading, PageHeader, PropertyPicker } from './shared';
import { useUnistays } from './store';
import {
  attachPropertyLinks,
  brlFromNumber,
  classifyInvoiceProduct,
  emptyProductForm,
  field,
  findExistingProduct,
  invoiceItemsFromParsed,
  mapProduct,
  maskBRL,
  parseBRL,
  parseNfeXml,
  productPhoto,
  productsForProperty,
  productStatus,
  statusLabel,
  suggestInvoiceSku,
  suggestProductSku,
  type CategoryOption,
  type InvoiceRow,
  type ProductForm,
  type StaffProduct,
  type StatusFilter,
  type UnitOption,
} from './products-logic';

const failure = (error: unknown) => toast.error(error instanceof Error ? error.message : 'Não foi possível concluir agora.');

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return <button type="button" className={`product-toggle ${on ? 'on' : ''}`} aria-pressed={on} aria-label={label} onClick={onClick}><i /></button>;
}

function CategoryStrip({ watch, children }: { watch: string; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const [prev, setPrev] = useState(false);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const update = () => {
      const chips = Array.from(el.children) as HTMLElement[];
      const contentWidth = chips.reduce((sum, chip, index) => sum + chip.offsetWidth + (index ? 8 : 0), 0);
      const overflow = contentWidth > el.clientWidth + 4;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
      setPrev(el.scrollLeft > 4);
      setMore(overflow && !atEnd);
    };
    update();
    const frame = requestAnimationFrame(update);
    el.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [watch]);
  return <div className={`product-chip-scroll${prev ? ' has-prev' : ''}${more ? ' has-more' : ''}`}>
    {prev && <button type="button" className="product-chip-more prev" aria-label="Voltar categorias" onClick={() => row.current?.scrollBy({ left: -168, behavior: 'smooth' })}><ChevronLeft size={18} /></button>}
    <div className="product-chips" ref={row}>{children}</div>
    {more && <button type="button" className="product-chip-more" aria-label="Ver mais categorias" onClick={() => row.current?.scrollBy({ left: 168, behavior: 'smooth' })}><ChevronRight size={18} /></button>}
  </div>;
}

function Stepper({ value, onChange, tone = 'primary' }: { value: string; onChange: (value: string) => void; tone?: 'primary' | 'in' | 'out' }) {
  const bump = (delta: number) => onChange(String(Math.max(0, (parseInt(value, 10) || 0) + delta)));
  return <div className="product-stepper">
    <button type="button" aria-label="Diminuir" onClick={() => bump(-1)}><Minus size={16} /></button>
    <input value={value} inputMode="numeric" onChange={event => onChange(event.target.value.replace(/\D/g, ''))} />
    <button type="button" className={tone} aria-label="Aumentar" onClick={() => bump(1)}><Plus size={16} /></button>
  </div>;
}

export function ProductsScreen() {
  const { propertyId, properties } = useUnistays();
  const [products, setProducts] = useState<StaffProduct[]>([]);
  const [inventory, setInventory] = useState<Record<string, unknown>[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [units, setUnits] = useState<UnitOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<StaffProduct | null>(null);
  const [form, setForm] = useState<ProductForm>(emptyProductForm());
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [inventoryItemId, setInventoryItemId] = useState<number | null>(null);
  const [baselineStock, setBaselineStock] = useState(0);
  const [moveType, setMoveType] = useState<'in' | 'out'>('in');
  const [moveQty, setMoveQty] = useState('0');
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: 'delete' | 'remove'; product: StaffProduct } | null>(null);
  const [busyConfirm, setBusyConfirm] = useState(false);
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const isEdit = editing != null;

  const propertyOptions = useMemo(() => properties.map(item => ({ id: item.id, name: item.name })), [properties]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [productRows, inventoryRows, categoryRows, unitRows] = await Promise.all([
        appApi.products(),
        appApi.inventoryItems().catch(() => []),
        appApi.productCategories().catch(() => []),
        appApi.unitsOfMeasure().catch(() => []),
      ]);
      setProducts(productRows.map(mapProduct));
      setInventory(inventoryRows);
      setCategories(categoryRows.map(row => ({ id: Number(field(row, 'id')), name: String(field(row, 'name') ?? '') })).filter(row => row.id && row.name));
      setUnits(unitRows.map(row => {
        const abbreviation = field(row, 'abbreviation') ?? field(row, 'symbol');
        return { id: Number(field(row, 'id')), name: String(field(row, 'name') ?? ''), ...(abbreviation ? { abbreviation: String(abbreviation) } : {}) };
      }).filter(row => row.id && row.name));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar os produtos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const linked = useMemo(() => attachPropertyLinks(products, inventory, propertyOptions), [products, inventory, propertyOptions]);
  const scoped = useMemo(() => productsForProperty(linked, propertyId), [linked, propertyId]);
  const stats = useMemo(() => ({
    total: scoped.length,
    low: scoped.filter(product => productStatus(product, product.propertyStock) === 'low').length,
    out: scoped.filter(product => productStatus(product, product.propertyStock) === 'out').length,
  }), [scoped]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return scoped.filter(product => {
      const status = productStatus(product, product.propertyStock);
      const matchesSearch = !query || product.name.toLowerCase().includes(query) || product.code.toLowerCase().includes(query) || (product.barcode || '').toLowerCase().includes(query);
      const matchesCategory = category === 'all' || String(product.categoryId) === category;
      const matchesStatus = statusFilter === 'all' || status === statusFilter;
      return matchesSearch && matchesCategory && matchesStatus;
    }).sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || a.name.localeCompare(b.name, 'pt-BR'));
  }, [scoped, search, category, statusFilter]);

  const resetForm = () => {
    setForm(emptyProductForm());
    setImagePreview(null);
    setImageUrl(null);
    setInventoryItemId(null);
    setBaselineStock(0);
    setMoveType('in');
    setMoveQty('0');
    setEditing(null);
  };

  const openCreate = () => {
    resetForm();
    setForm({
      ...emptyProductForm(),
      propertyId: propertyId ? String(propertyId) : propertyOptions[0] ? String(propertyOptions[0].id) : '',
      category: categories[0] ? String(categories[0].id) : '',
      unit: units[0] ? String(units[0].id) : '',
    });
    setFormOpen(true);
  };

  const openEdit = async (product: StaffProduct) => {
    setEditing(product);
    setForm({
      ...emptyProductForm(),
      name: product.name,
      sku: product.code,
      barcode: product.barcode || '',
      description: product.description || '',
      unit: product.unitId ? String(product.unitId) : '',
      category: product.categoryId ? String(product.categoryId) : '',
      costPrice: brlFromNumber(product.costPrice),
      salePrice: brlFromNumber(product.salePrice),
      trackStock: product.trackStock,
      isFeatured: product.isFeatured,
      isPromotion: product.isPromotion,
      minStock: String(product.minStock ?? 0),
      initialStock: String(product.propertyStock ?? product.stockQuantity ?? 0),
      propertyId: propertyId ? String(propertyId) : product.propertyId ? String(product.propertyId) : propertyOptions[0] ? String(propertyOptions[0].id) : '',
      isActive: product.status !== 'inactive',
    });
    setBaselineStock(Number(product.propertyStock ?? product.stockQuantity ?? 0));
    setMoveType('in');
    setMoveQty('0');
    setImagePreview(productPhoto(product) || null);
    setImageUrl(productPhoto(product) || null);
    setInventoryItemId(product.inventoryItemId);
    setFormOpen(true);
    try {
      const lookupPropertyId = propertyId || product.propertyId || undefined;
      const items = await appApi.inventoryItems({ ...(lookupPropertyId ? { propertyId: lookupPropertyId } : {}), search: product.code });
      const match = items.find(item => Number(field(item, 'productId')) === product.id || String(field(item, 'sku') || '') === product.code);
      if (match && field(match, 'id')) {
        const current = Number(field(match, 'currentStock') ?? product.propertyStock ?? 0);
        setInventoryItemId(Number(field(match, 'id')));
        setBaselineStock(current);
        setForm(currentForm => ({
          ...currentForm,
          propertyId: String(field(match, 'propertyId') || product.propertyId || propertyId || ''),
          initialStock: String(current),
          minStock: String(field(match, 'minStock') ?? product.minStock ?? 0),
        }));
      }
    } catch {
      /* estoque opcional */
    }
  };

  const uploadImage = async (file: File) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (file.type && !allowed.includes(file.type) && !file.type.startsWith('image/')) {
      toast.error('Use JPEG, PNG ou WEBP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Imagem até 5MB.');
      return;
    }
    setUploading(true);
    try {
      const uploaded = await appApi.uploadProductImage(file);
      const url = uploaded.fullUrl ?? uploaded.url ?? null;
      if (!url) {
        toast.error('Servidor não retornou URL da imagem');
        return;
      }
      setImageUrl(url);
      setImagePreview(url);
      toast.success('Foto do produto salva');
    } catch (err) {
      failure(err);
    } finally {
      setUploading(false);
      if (galleryRef.current) galleryRef.current.value = '';
      if (cameraRef.current) cameraRef.current.value = '';
    }
  };

  const moveAmount = parseInt(moveQty, 10) || 0;
  const predictedStock = isEdit
    ? moveType === 'out' ? Math.max(0, baselineStock - moveAmount) : baselineStock + moveAmount
    : parseInt(form.initialStock, 10) || 0;
  const appliedMove = predictedStock - baselineStock;
  const unitLabel = units.find(unit => String(unit.id) === form.unit)?.abbreviation || 'un';

  const save = async () => {
    if (!form.name.trim()) { toast.error('Informe o nome do produto'); return; }
    if (!form.sku.trim()) { toast.error('Informe ou gere o código SKU'); return; }
    if (!form.category) { toast.error('Selecione a categoria'); return; }
    if (!form.salePrice) { toast.error('Informe o preço de venda'); return; }
    if (propertyOptions.length > 0 && !form.propertyId) { toast.error('Selecione a propriedade'); return; }
    setSaving(true);
    try {
      const costPrice = form.costPrice ? parseBRL(form.costPrice) : null;
      const salePrice = form.salePrice ? parseBRL(form.salePrice) : null;
      const minStock = parseInt(form.minStock, 10) || 0;
      const payload = {
        code: form.sku.trim(),
        name: form.name.trim(),
        barcode: form.barcode.trim() || null,
        categoryId: Number(form.category),
        unitId: form.unit ? Number(form.unit) : null,
        description: form.description.trim() || null,
        costPrice: costPrice != null && Number.isFinite(costPrice) ? costPrice : null,
        salePrice: salePrice != null && Number.isFinite(salePrice) ? salePrice : null,
        stockQuantity: predictedStock,
        minStock,
        trackStock: form.trackStock,
        isFeatured: form.isFeatured,
        isPromotion: form.isPromotion,
        status: form.isActive ? 'active' : 'inactive',
        images: imageUrl ? [imageUrl] : null,
        propertyId: form.propertyId ? Number(form.propertyId) : null,
      };
      const saved = isEdit ? await appApi.updateProduct(editing!.id, payload) : await appApi.createProduct(payload);
      let productId = Number(field(saved, 'id') ?? editing?.id);
      if (!productId && !isEdit) {
        const list = await appApi.products();
        productId = Number(field(list.find(item => String(field(item, 'code') ?? field(item, 'sku') ?? '') === form.sku.trim()) ?? {}, 'id')) || 0;
      }
      const propId = Number(form.propertyId) || propertyId || 0;
      if (form.trackStock && productId && propId) {
        try {
          let invId = inventoryItemId;
          if (!invId) {
            const items = await appApi.inventoryItems({ search: form.sku.trim() });
            const match = items.find(item => Number(field(item, 'productId')) === productId || String(field(item, 'sku') || '') === form.sku.trim());
            invId = Number(match ? field(match, 'id') : 0) || null;
          }
          if (invId) {
            await appApi.updateInventoryItem(invId, { propertyId: propId, currentStock: predictedStock, minStock, costPrice, sellingPrice: salePrice });
          } else {
            await appApi.createInventoryItem({
              productId,
              propertyId: propId,
              name: form.name.trim(),
              sku: form.sku.trim(),
              barcode: form.barcode.trim() || null,
              unit: unitLabel,
              currentStock: predictedStock,
              minStock,
              costPrice,
              sellingPrice: salePrice,
              imageUrl,
            });
          }
        } catch {
          toast.message('Produto salvo', { description: 'Estoque não sincronizou agora' });
        }
      }
      toast.success(isEdit ? 'Produto atualizado' : 'Produto cadastrado');
      setFormOpen(false);
      resetForm();
      await load();
    } catch (err) {
      failure(err);
    } finally {
      setSaving(false);
    }
  };

  const runConfirm = async () => {
    if (!confirm || busyConfirm) return;
    setBusyConfirm(true);
    try {
      if (confirm.kind === 'delete') {
        await appApi.deleteProduct(confirm.product.id);
        toast.success('Produto removido');
      } else {
        if (confirm.product.inventoryItemId) await appApi.deleteInventoryItem(confirm.product.inventoryItemId);
        const remaining = confirm.product.propertyLinks.filter(link => link.propertyId !== propertyId).map(link => link.propertyId);
        if (confirm.product.propertyId === propertyId && remaining[0]) {
          await appApi.updateProduct(confirm.product.id, { propertyId: remaining[0] });
        }
        toast.success('Produto retirado desta propriedade');
      }
      setConfirm(null);
      await load();
    } catch (err) {
      failure(err);
    } finally {
      setBusyConfirm(false);
    }
  };

  return <>
    <PageHeader title="Produtos" subtitle="Catálogo, estoque e preços do cardápio." />
    <main className="page-content products-page">
      <PropertyPicker />
      <div className="mini-stats product-stats">
        <button type="button" className={`card ${statusFilter === 'all' ? 'selected' : ''}`} onClick={() => setStatusFilter('all')}><small>Total</small><strong>{stats.total}</strong></button>
        <button type="button" className={`card ${statusFilter === 'low' ? 'selected' : ''}`} onClick={() => setStatusFilter(statusFilter === 'low' ? 'all' : 'low')}><small>Baixo</small><strong>{stats.low}</strong></button>
        <button type="button" className={`card ${statusFilter === 'out' ? 'selected' : ''}`} onClick={() => setStatusFilter(statusFilter === 'out' ? 'all' : 'out')}><small>Zerados</small><strong>{stats.out}</strong></button>
      </div>
      <label className="product-search"><Search size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar nome, SKU ou código de barras" /></label>
      <CategoryStrip watch={`${categories.map(item => item.id).join(',')}|${statusFilter}`}>
        <button type="button" className={category === 'all' ? 'selected' : ''} onClick={() => setCategory('all')}>Todas</button>
        {categories.map(item => <button type="button" key={item.id} className={category === String(item.id) ? 'selected' : ''} onClick={() => setCategory(String(item.id))}>{item.name}</button>)}
        <button type="button" className={statusFilter === 'inactive' ? 'selected' : ''} onClick={() => setStatusFilter(statusFilter === 'inactive' ? 'all' : 'inactive')}>Inativos</button>
      </CategoryStrip>
      {loading ? <Loading text="Carregando produtos…" /> : error ? <ErrorState message={error} retry={() => void load()} /> : visible.length === 0 ? <Empty /> : visible.map(product => {
        const status = productStatus(product, product.propertyStock);
        const photo = productPhoto(product);
        return <article key={product.id} className="card product-card">
          <button type="button" className="product-card-main" onClick={() => void openEdit(product)}>
            <span className="product-thumb">{photo ? <img src={absoluteUrl(photo)} alt="" /> : <Package size={22} />}</span>
            <span className="product-card-copy">
              <span className="task-top"><strong>{product.name}</strong><span className={`status ${status === 'active' ? 'green' : status === 'inactive' ? 'purple' : status === 'low' ? 'orange' : 'red'}`}>{statusLabel(status)}</span></span>
              {(product.isFeatured || product.isPromotion) && <span className="product-badges">{product.isFeatured && <em><Sparkles size={11} />Destaque</em>}{product.isPromotion && <em className="promo"><Tag size={11} />Promoção</em>}</span>}
              <small>{product.code} · {product.category || 'Sem categoria'}</small>
              <span className="product-card-meta"><b>{product.salePrice != null ? money(product.salePrice) : '—'}</b><i className={status === 'out' ? 'out' : status === 'low' ? 'low' : ''}>{product.propertyStock} un</i></span>
            </span>
          </button>
          <div className="product-card-actions">
            <button type="button" onClick={() => void openEdit(product)}>Editar</button>
            <button type="button" className="danger" onClick={() => setConfirm({ kind: product.inventoryItemId || product.propertyLinks.length ? 'remove' : 'delete', product })}>{product.inventoryItemId || product.propertyLinks.length ? 'Tirar' : 'Excluir'}</button>
          </div>
        </article>;
      })}
      <div className="product-toolbar">
        <button type="button" className="outline-button" onClick={() => setImportOpen(true)}><FileText size={16} />Ler nota</button>
        <button type="button" className="primary-button" onClick={openCreate}><Plus size={16} />Novo produto</button>
      </div>
    </main>

    <input ref={galleryRef} type="file" accept="image/jpeg,image/png,image/webp,image/*" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void uploadImage(file); }} />
    <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void uploadImage(file); }} />

    <Sheet open={formOpen} onOpenChange={open => { setFormOpen(open); if (!open) resetForm(); }}>
      <SheetContent side="right" className="product-sheet">
        <header className="product-sheet-head">
          <span className="product-sheet-kicker">{isEdit ? 'EDIÇÃO' : 'NOVO CADASTRO'}</span>
          <SheetTitle>{isEdit ? 'Editar produto' : 'Novo produto'}</SheetTitle>
          <SheetDescription>Foto, dados, preço e estoque no mesmo painel.</SheetDescription>
        </header>
        <div className="product-sheet-body">
          <section className="card product-photo-card">
            <div className="product-photo-frame">
              {uploading ? <LoaderCircle className="pix-spinner" size={28} /> : imagePreview ? <img src={absoluteUrl(imagePreview)} alt="Foto do produto" /> : <Camera size={28} />}
              {imagePreview && !uploading && <button type="button" aria-label="Remover foto" onClick={() => { setImagePreview(null); setImageUrl(null); }}><X size={14} /></button>}
            </div>
            <div className="product-photo-actions">
              <button type="button" className="primary-button" onClick={() => cameraRef.current?.click()}><Camera size={15} />Tirar foto</button>
              <button type="button" className="outline-button" onClick={() => galleryRef.current?.click()}><ImageIcon size={15} />Galeria</button>
            </div>
          </section>
          <section className="card product-form-card">
            <label className="form-label">Nome<input value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} placeholder="Ex: Água mineral 500ml" /></label>
            <label className="form-label">SKU<span className="product-inline-action"><input value={form.sku} onChange={event => setForm(current => ({ ...current, sku: event.target.value.toUpperCase() }))} placeholder="Código do produto" /><button type="button" onClick={() => setForm(current => ({ ...current, sku: suggestProductSku(current.name) }))}><Wand2 size={14} />Gerar</button></span></label>
            <label className="form-label">Código de barras<input value={form.barcode} inputMode="numeric" onChange={event => setForm(current => ({ ...current, barcode: event.target.value }))} placeholder="EAN opcional" /></label>
            <label className="form-label">Descrição<textarea value={form.description} rows={3} onChange={event => setForm(current => ({ ...current, description: event.target.value }))} placeholder="Detalhe para o cardápio ou estoque" /></label>
          </section>
          <section className="card product-form-card">
            <p className="product-section-label">Categoria</p>
            {categories.length === 0 ? <p className="helper-text">Nenhuma categoria cadastrada.</p> : <CategoryStrip watch={categories.map(item => item.id).join(',')}>{categories.map(item => <button type="button" key={item.id} className={form.category === String(item.id) ? 'selected' : ''} onClick={() => setForm(current => ({ ...current, category: String(item.id) }))}>{item.name}</button>)}</CategoryStrip>}
            <label className="form-label">Unidade<select value={form.unit} onChange={event => setForm(current => ({ ...current, unit: event.target.value }))}><option value="">Selecione</option>{units.map(unit => <option key={unit.id} value={unit.id}>{unit.name}{unit.abbreviation ? ` (${unit.abbreviation})` : ''}</option>)}</select></label>
            <div className="product-price-grid">
              <label className="form-label">Custo<input value={form.costPrice} inputMode="numeric" onChange={event => setForm(current => ({ ...current, costPrice: maskBRL(event.target.value) }))} placeholder="0,00" /></label>
              <label className="form-label">Venda<input value={form.salePrice} inputMode="numeric" onChange={event => setForm(current => ({ ...current, salePrice: maskBRL(event.target.value) }))} placeholder="0,00" /></label>
            </div>
          </section>
          <section className="card product-form-card">
            <div className="product-switch-row"><div><strong>Controlar estoque</strong><small>Quantidade disponível na listagem</small></div><Toggle on={form.trackStock} label="Controlar estoque" onClick={() => setForm(current => ({ ...current, trackStock: !current.trackStock }))} /></div>
            {form.trackStock && <>
              {isEdit ? <>
                <div className="product-stock-now"><small>Estoque atual</small><strong>{baselineStock} <span>{unitLabel}</span></strong></div>
                <div className="product-move-toggle">
                  <button type="button" className={moveType === 'in' ? 'in' : ''} onClick={() => setMoveType('in')}>Adicionar</button>
                  <button type="button" className={moveType === 'out' ? 'out' : ''} onClick={() => { setMoveType('out'); setMoveQty(String(Math.min(parseInt(moveQty, 10) || 0, baselineStock))); }}>Subtrair</button>
                </div>
                <Stepper value={moveQty} tone={moveType} onChange={value => setMoveQty(moveType === 'out' ? String(Math.min(parseInt(value, 10) || 0, baselineStock)) : value)} />
                <div className="product-quick-qty">{[1, 5, 10].map(qty => <button type="button" key={qty} onClick={() => setMoveQty(String(moveType === 'out' ? Math.min(baselineStock, (parseInt(moveQty, 10) || 0) + qty) : (parseInt(moveQty, 10) || 0) + qty))}>{moveType === 'in' ? `+${qty}` : `-${qty}`}</button>)}</div>
                <div className={`product-stock-forecast ${appliedMove > 0 ? 'in' : appliedMove < 0 ? 'out' : ''}`}><small>Estoque previsto</small><strong>{predictedStock} {unitLabel}</strong><p>{appliedMove === 0 ? 'Sem alteração no estoque.' : appliedMove > 0 ? `Ao salvar, entram ${appliedMove} ${unitLabel}.` : `Ao salvar, saem ${Math.abs(appliedMove)} ${unitLabel}.`}</p></div>
              </> : <>
                <p className="product-section-label">Estoque inicial</p>
                <Stepper value={form.initialStock} onChange={value => setForm(current => ({ ...current, initialStock: value }))} />
              </>}
              <label className="form-label">Estoque mínimo<input value={form.minStock} inputMode="numeric" onChange={event => setForm(current => ({ ...current, minStock: event.target.value.replace(/\D/g, '') }))} /></label>
            </>}
            <label className="form-label">Propriedade<select value={form.propertyId} onChange={event => setForm(current => ({ ...current, propertyId: event.target.value }))}><option value="">Selecione</option>{propertyOptions.map(property => <option key={property.id} value={property.id}>{property.name}</option>)}</select></label>
            <div className="product-switch-row"><div><strong>Em destaque</strong><small>Aparece primeiro na listagem</small></div><Toggle on={form.isFeatured} label="Em destaque" onClick={() => setForm(current => ({ ...current, isFeatured: !current.isFeatured }))} /></div>
            <div className="product-switch-row"><div><strong>Promoção</strong><small>Exibe selo no cardápio</small></div><Toggle on={form.isPromotion} label="Promoção" onClick={() => setForm(current => ({ ...current, isPromotion: !current.isPromotion }))} /></div>
            <div className="product-switch-row"><div><strong>Produto ativo</strong><small>Inativo some da venda</small></div><Toggle on={form.isActive} label="Produto ativo" onClick={() => setForm(current => ({ ...current, isActive: !current.isActive }))} /></div>
          </section>
          {isEdit && <button type="button" className="product-delete" onClick={() => { setFormOpen(false); setConfirm({ kind: 'delete', product: editing! }); }}><Trash2 size={15} />Excluir produto</button>}
        </div>
        <footer className="product-sheet-foot">
          <button type="button" className="primary-button" disabled={saving || uploading} onClick={() => void save()}>{saving ? <LoaderCircle className="pix-spinner" size={16} /> : <Check size={16} />}{isEdit ? 'Salvar alterações' : 'Cadastrar produto'}</button>
        </footer>
      </SheetContent>
    </Sheet>

    <InvoiceSheet open={importOpen} onOpenChange={setImportOpen} products={linked} categories={categories} units={units} propertyId={propertyId} onDone={() => void load()} />

    {confirm && <div className="product-confirm" role="dialog" aria-modal="true">
      <button type="button" className="product-confirm-backdrop" aria-label="Cancelar" onClick={() => setConfirm(null)} />
      <div className="card">
        <strong>{confirm.kind === 'delete' ? 'Excluir produto' : 'Tirar da propriedade'}</strong>
        <p>{confirm.kind === 'delete' ? `${confirm.product.name} será removido do catálogo.` : `${confirm.product.name} deixa de aparecer nesta propriedade.`}</p>
        <button type="button" className="primary-button" disabled={busyConfirm} onClick={() => void runConfirm()}>{busyConfirm ? 'Confirmando…' : 'Confirmar'}</button>
        <button type="button" className="text-button" onClick={() => setConfirm(null)}>Cancelar</button>
      </div>
    </div>}
  </>;
}

function InvoiceSheet({ open, onOpenChange, products, categories, units, propertyId, onDone }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: StaffProduct[];
  categories: CategoryOption[];
  units: UnitOption[];
  propertyId: number | null;
  onDone: () => void;
}) {
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [sourceLabel, setSourceLabel] = useState('');
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const xmlRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const buildRows = (items: Array<{ lineNumber: number; code: string; ean: string; description: string; ncm: string; unit: string; quantity: number; unitPrice: number }>) => {
    setRows(items.map(item => {
      const sku = suggestInvoiceSku(item.code, item.ean && item.ean !== 'SEM GTIN' ? item.ean : '', item.lineNumber);
      const classified = classifyInvoiceProduct(item.description, item.ncm, item.unit, item.unitPrice, categories, units);
      const existing = findExistingProduct(products, sku, item.ean && item.ean !== 'SEM GTIN' ? item.ean : '');
      return {
        include: true,
        lineNumber: item.lineNumber,
        name: item.description,
        sku,
        barcode: item.ean && item.ean !== 'SEM GTIN' ? item.ean : '',
        ncm: item.ncm,
        unit: item.unit,
        unitId: classified.unitId,
        quantity: Math.max(0, Math.round(item.quantity)),
        costPrice: item.unitPrice,
        salePrice: classified.suggestedSalePrice || item.unitPrice,
        categoryId: classified.categoryId,
        existingId: existing?.id ?? null,
      };
    }));
  };

  const readFile = async (file: File, kind: 'xml' | 'pdf' | 'image') => {
    setReading(true);
    try {
      if (kind === 'xml') {
        const parsed = parseNfeXml(await file.text());
        if (!parsed.items.length) throw new Error('O XML não trouxe itens de produto.');
        setSourceLabel(parsed.emitterName);
        buildRows(parsed.items);
        return;
      }
      let payload: Record<string, unknown>;
      if (kind === 'image' || file.type.startsWith('image/')) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
          reader.readAsDataURL(file);
        });
        payload = { imageDataUrl: dataUrl };
      } else {
        const text = new TextDecoder('latin1').decode(await file.arrayBuffer());
        const extracted = [...text.matchAll(/\(([^)]{4,})\)/g)].map(match => match[1]).join(' ');
        if (extracted.trim().length < 40) throw new Error('Não foi possível ler o PDF. Envie o XML ou uma foto da nota.');
        payload = { text: extracted.slice(0, 8000) };
      }
      const parsed = await appApi.parseProductInvoice(payload);
      const items = invoiceItemsFromParsed(parsed);
      if (!items.length) throw new Error('A nota não trouxe itens de produto.');
      setSourceLabel(String(field(parsed, 'emitterName') || 'Nota fiscal'));
      buildRows(items);
    } catch (err) {
      failure(err);
    } finally {
      setReading(false);
      for (const ref of [xmlRef, pdfRef, imageRef, cameraRef]) if (ref.current) ref.current.value = '';
    }
  };

  const importRows = async () => {
    if (!propertyId) { toast.error('Selecione o empreendimento'); return; }
    const selected = rows.filter(row => row.include);
    if (!selected.length) { toast.error('Marque ao menos um item'); return; }
    if (selected.some(row => !row.existingId && (!row.categoryId || !row.name.trim() || !row.sku.trim()))) { toast.error('Confira nome, SKU e categoria dos itens novos'); return; }
    setImporting(true);
    let created = 0;
    let stocked = 0;
    let failed = 0;
    try {
      for (const row of selected) {
        try {
          if (row.existingId) {
            const items = await appApi.inventoryItems({ propertyId, search: row.sku });
            const found = items.find(item => Number(field(item, 'productId')) === row.existingId || String(field(item, 'sku') || '') === row.sku);
            let itemId = Number(found ? field(found, 'id') : 0) || 0;
            if (!itemId) {
              const createdItem = await appApi.createInventoryItem({ productId: row.existingId, propertyId, name: row.name, sku: row.sku, barcode: row.barcode || null, unit: row.unit || 'un', currentStock: 0, minStock: 0, costPrice: row.costPrice, sellingPrice: row.salePrice });
              itemId = Number(field(createdItem, 'id')) || 0;
            }
            if (!itemId || row.quantity <= 0) throw new Error('Não foi possível lançar o estoque');
            await appApi.createInventoryMovement({ itemId, type: 'in', quantity: row.quantity, unitCost: row.costPrice, reason: 'Entrada via importação NF-e', notes: row.name });
            stocked += 1;
          } else {
            await appApi.createProduct({
              code: row.sku.trim().slice(0, 50),
              name: row.name.trim(),
              barcode: row.barcode.trim() || null,
              categoryId: Number(row.categoryId),
              unitId: row.unitId ? Number(row.unitId) : null,
              description: row.ncm ? `NCM ${row.ncm}` : null,
              costPrice: row.costPrice,
              salePrice: row.salePrice,
              stockQuantity: row.quantity,
              minStock: 0,
              trackStock: true,
              status: 'active',
              propertyId,
            });
            created += 1;
          }
        } catch {
          failed += 1;
        }
      }
      toast.success(`Nota importada: ${created} novo(s), ${stocked} com estoque${failed ? `, ${failed} falha(s)` : ''}.`);
      setRows([]);
      onOpenChange(false);
      onDone();
    } finally {
      setImporting(false);
    }
  };

  return <Sheet open={open} onOpenChange={next => { onOpenChange(next); if (!next) { setRows([]); setSourceLabel(''); } }}>
    <SheetContent side="right" className="product-sheet">
      <header className="product-sheet-head">
        <span className="product-sheet-kicker">ENTRADA DE NOTA</span>
        <SheetTitle>Ler nota fiscal</SheetTitle>
        <SheetDescription>XML, PDF, imagem ou câmera. Itens já cadastrados entram no estoque.</SheetDescription>
      </header>
      <div className="product-sheet-body">
        {reading ? <Loading text="Lendo a nota…" /> : rows.length === 0 ? <div className="product-import-grid">
          <button type="button" onClick={() => xmlRef.current?.click()}><FileCode2 size={20} /><strong>XML</strong><small>NF-e oficial</small></button>
          <button type="button" onClick={() => pdfRef.current?.click()}><FileText size={20} /><strong>PDF</strong><small>DANFE</small></button>
          <button type="button" onClick={() => imageRef.current?.click()}><ImageIcon size={20} /><strong>Imagem</strong><small>Galeria da nota</small></button>
          <button type="button" onClick={() => cameraRef.current?.click()}><Camera size={20} /><strong>Câmera</strong><small>Fotografar a nota</small></button>
        </div> : <>
          <p className="helper-text">{sourceLabel} · {rows.length} item(ns)</p>
          {rows.map((row, index) => <article key={`${row.lineNumber}-${row.sku}`} className="card product-import-row">
            <label className="product-switch-row"><div><strong>{row.name}</strong><small>{row.existingId ? 'Já cadastrado · entra no estoque' : 'Novo produto'}</small></div><Toggle on={row.include} label={`Incluir ${row.name}`} onClick={() => setRows(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, include: !item.include } : item))} /></label>
            <div className="product-price-grid">
              <label className="form-label">SKU<input value={row.sku} onChange={event => setRows(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, sku: event.target.value.toUpperCase() } : item))} /></label>
              <label className="form-label">Qtd<input value={String(row.quantity)} inputMode="numeric" onChange={event => setRows(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, quantity: parseInt(event.target.value.replace(/\D/g, ''), 10) || 0 } : item))} /></label>
            </div>
            {!row.existingId && <label className="form-label">Categoria<select value={row.categoryId} onChange={event => setRows(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, categoryId: event.target.value } : item))}>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>}
            <div className="product-price-grid">
              <label className="form-label">Custo<input value={brlFromNumber(row.costPrice)} inputMode="numeric" onChange={event => setRows(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, costPrice: parseBRL(maskBRL(event.target.value)) } : item))} /></label>
              <label className="form-label">Venda<input value={brlFromNumber(row.salePrice)} inputMode="numeric" onChange={event => setRows(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, salePrice: parseBRL(maskBRL(event.target.value)) } : item))} /></label>
            </div>
          </article>)}
        </>}
      </div>
      {rows.length > 0 && <footer className="product-sheet-foot"><button type="button" className="primary-button" disabled={importing} onClick={() => void importRows()}>{importing ? 'Importando…' : 'Importar itens marcados'}</button></footer>}
      <input ref={xmlRef} type="file" accept=".xml,text/xml,application/xml" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void readFile(file, 'xml'); }} />
      <input ref={pdfRef} type="file" accept="application/pdf,.pdf" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void readFile(file, 'pdf'); }} />
      <input ref={imageRef} type="file" accept="image/*" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void readFile(file, 'image'); }} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void readFile(file, 'image'); }} />
    </SheetContent>
  </Sheet>;
}
