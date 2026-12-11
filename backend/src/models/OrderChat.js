const mongoose = require('mongoose');

const orderChatSchema = new mongoose.Schema({
    order: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Order',
        required: true
    },
    sender: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    senderModel: {
        type: String,
        enum: ['Customer', 'Tailor'],
        required: true
    },
    // Text is optional when the message carries photos, videos or a voice note
    message: {
        type: String,
        default: ''
    },
    attachments: [{
        _id: false,
        kind: { type: String, enum: ['image', 'video', 'audio'], required: true },
        url: { type: String, required: true },
        duration: { type: Number }, // seconds, for voice notes / videos
        name: { type: String }
    }],
    isRead: {
        type: Boolean,
        default: false
    }
}, {
    timestamps: true
});

// Index to quickly fetch chats for an order
orderChatSchema.index({ order: 1, createdAt: 1 });

module.exports = mongoose.model('OrderChat', orderChatSchema);
