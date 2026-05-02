import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Plus, Edit2, CheckCircle2 } from 'lucide-react';
import PartsOrderForm from './PartsOrderForm';

export default function PartsOrderList() {
  const [orders, setOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadOrders();
    const unsub = base44.entities.PartsOrder.subscribe(() => loadOrders());
    return unsub;
  }, []);

  const loadOrders = async () => {
    try {
      const data = await base44.asServiceRole.entities.PartsOrder.list('-created_date', 100);
      setOrders(data);
      setLoading(false);
    } catch (error) {
      console.error('Load orders error:', error);
      setLoading(false);
    }
  };

  const createNewOrder = async () => {
    try {
      const orderNum = `PO-${Date.now()}`;
      const newOrder = await base44.asServiceRole.entities.PartsOrder.create({
        order_number: orderNum,
        status: 'draft'
      });
      setSelectedOrder(newOrder);
      setShowForm(true);
    } catch (error) {
      console.error('Create order error:', error);
    }
  };

  const updateOrderStatus = async (orderId, newStatus) => {
    try {
      await base44.asServiceRole.entities.PartsOrder.update(orderId, { status: newStatus });
      await loadOrders();
    } catch (error) {
      console.error('Update order error:', error);
    }
  };

  const statusColors = {
    draft: 'bg-slate-100 text-slate-700',
    approved: 'bg-blue-100 text-blue-700',
    ordered: 'bg-yellow-100 text-yellow-700',
    received: 'bg-green-100 text-green-700'
  };

  const statusSteps = ['draft', 'approved', 'ordered', 'received'];

  if (loading) return <div>Loading...</div>;

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">Parts Orders</h2>
        <Button onClick={createNewOrder} className="gap-2">
          <Plus className="h-4 w-4" /> New Order
        </Button>
      </div>

      <div className="grid gap-4">
        {orders.map(order => {
          const currentStatusIdx = statusSteps.indexOf(order.status);

          return (
            <Card key={order.id} className="p-4">
              <div className="flex justify-between items-start mb-3">
                <div>
                  <h3 className="font-semibold">{order.order_number}</h3>
                  <p className="text-sm text-muted-foreground">Created {new Date(order.created_date).toLocaleDateString()}</p>
                </div>
                <div className="flex gap-2">
                  <span className={`px-2 py-1 rounded text-sm font-medium ${statusColors[order.status]}`}>
                    {order.status.charAt(0).toUpperCase() + order.status.slice(1)}
                  </span>
                </div>
              </div>

              {/* Status Steps */}
              <div className="flex items-center gap-1 mb-4">
                {statusSteps.map((step, idx) => (
                  <div key={step} className="flex items-center flex-1">
                    <button
                      onClick={() => updateOrderStatus(order.id, step)}
                      className={`h-8 w-8 rounded-full flex items-center justify-center text-sm font-medium ${
                        idx <= currentStatusIdx
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                      disabled={idx < currentStatusIdx}
                    >
                      {idx < currentStatusIdx ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                    </button>
                    {idx < statusSteps.length - 1 && (
                      <div className={`flex-1 h-1 mx-1 ${idx < currentStatusIdx ? 'bg-blue-600' : 'bg-slate-200'}`} />
                    )}
                  </div>
                ))}
              </div>

              {/* Order Details */}
              <div className="grid grid-cols-3 gap-4 text-sm mb-3 pb-3 border-b border-border">
                <div>
                  <p className="text-muted-foreground">Total Cost</p>
                  <p className="font-semibold">£{order.total_cost?.toFixed(2) || '0.00'}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Total Sell</p>
                  <p className="font-semibold">£{order.total_sell_price?.toFixed(2) || '0.00'}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Margin</p>
                  <p className="font-semibold">£{(order.total_sell_price - order.total_cost)?.toFixed(2) || '0.00'}</p>
                </div>
              </div>

              {order.supplier_url && (
                <p className="text-sm mb-3">
                  <a href={order.supplier_url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                    📦 View Supplier Order
                  </a>
                </p>
              )}

              <Button 
                variant="outline" 
                size="sm"
                onClick={() => {
                  setSelectedOrder(order);
                  setShowForm(true);
                }}
                className="gap-2"
              >
                <Edit2 className="h-4 w-4" /> Edit Order
              </Button>
            </Card>
          );
        })}
      </div>

      {showForm && selectedOrder && (
        <PartsOrderForm
          orderId={selectedOrder.id}
          onClose={() => setShowForm(false)}
          onSave={async () => {
            await loadOrders();
            setShowForm(false);
          }}
        />
      )}
    </div>
  );
}