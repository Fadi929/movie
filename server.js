// ==========================================
// 1. IMPORTS AND SETUP
// ==========================================
const express = require('express');
const fs = require('fs').promises; // Use promises for easier async/await
const path = require('path');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid'); // Generates unique IDs
require('dotenv').config(); // Loads variables from .env file

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'data', 'movies.json');

// ==========================================
// 2. MIDDLEWARE
// ==========================================
app.use(express.json()); // Allows us to read JSON body in requests
app.use(cors()); // Enables frontend integration (as per Task 2)

// ==========================================
// 3. HELPER FUNCTIONS (Read/Write File)
// ==========================================
const readMovies = async () => {
    try {
        const data = await fs.readFile(DB_PATH, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        // If file doesn't exist or is empty, return an empty array
        return [];
    }
};

const writeMovies = async (movies) => {
    await fs.writeFile(DB_PATH, JSON.stringify(movies, null, 2));
};

// ==========================================
// 4. SECURITY MIDDLEWARE (Authentication)
// ==========================================
// This checks if the user provided the correct API Key
const authenticate = (req, res, next) => {
    const apiKey = req.headers['x-api-key'];
    
    // Check against the key in your .env file
    if (apiKey === process.env.API_KEY) { 
        next();
    } else {
        res.status(401).json({ error: 'Unauthorized: Invalid API Key' });
    }
};

// ==========================================
// 5. ROUTES
// ==========================================

// TASK 1: Add a new movie review (POST)
app.post('/api/movies', authenticate, async (req, res) => {
    try {
        const { movieTitle, director, reviewText, rating, tags } = req.body;
        // We simulate a logged-in user by passing a username in the headers
        const user = req.headers['x-username']; 

        // Validation
        if (!movieTitle || !director || !reviewText || !rating || !user) {
            return res.status(400).json({ error: 'Missing required fields (title, director, review, rating) or x-username header' });
        }
        if (rating < 1 || rating > 10) {
            return res.status(400).json({ error: 'Rating must be between 1 and 10' });
        }

        const movies = await readMovies();

        // Check for Duplicates (Same movie reviewed by same user)
        const isDuplicate = movies.some(m => 
            m.movieTitle.toLowerCase() === movieTitle.toLowerCase() && 
            m.user === user
        );

        if (isDuplicate) {
            return res.status(409).json({ error: 'You have already reviewed this movie.' });
        }

        // Create the new review object
        const newReview = {
            id: uuidv4(),
            movieTitle,
            director,
            reviewText,
            rating: Number(rating),
            tags: tags || [],
            user, // We store who made the review so we can check permission later
            date: new Date().toISOString()
        };

        movies.push(newReview);
        await writeMovies(movies);

        res.status(201).json({ message: 'Review added successfully', review: newReview });

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

// TASK 2: Get all reviews with filtering & sorting (GET)
app.get('/api/movies', async (req, res) => {
    try {
        let movies = await readMovies();
        const { director, rating, tag, sort } = req.query;

        // Filtering
        if (director) {
            movies = movies.filter(m => m.director.toLowerCase().includes(director.toLowerCase()));
        }
        if (rating) {
            movies = movies.filter(m => m.rating === Number(rating));
        }
        if (tag) {
            movies = movies.filter(m => m.tags.includes(tag));
        }

        // Sorting
        if (sort) {
            if (sort === 'rating') {
                movies.sort((a, b) => b.rating - a.rating); // Highest rating first
            } else if (sort === 'date') {
                movies.sort((a, b) => new Date(b.date) - new Date(a.date)); // Newest date first
            }
        }

        res.json(movies);

    } catch (error) {
        res.status(500).json({ error: 'Failed to retrieve movies' });
    }
});

// TASK 3: Update an existing review (PUT)
app.put('/api/movies/:id', authenticate, async (req, res) => {
    try {
        const { id } = req.params;
        const { reviewText, rating, tags } = req.body;
        const currentUser = req.headers['x-username']; // Identify who is trying to update

        const movies = await readMovies();
        const index = movies.findIndex(m => m.id === id);

        // Check if review exists
        if (index === -1) {
            return res.status(404).json({ error: 'Review not found' });
        }

        // Authorization Check: Does the current user own this review?
        if (movies[index].user !== currentUser) {
            return res.status(403).json({ error: 'Permission denied: You can only edit your own reviews' });
        }

        // Update fields if they are provided
        if (reviewText) movies[index].reviewText = reviewText;
        if (rating) movies[index].rating = Number(rating);
        if (tags) movies[index].tags = tags;

        await writeMovies(movies);
        res.json({ message: 'Review updated successfully', review: movies[index] });

    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// TASK 4: Delete a review (DELETE)
app.delete('/api/movies/:id', authenticate, async (req, res) => {
    try {
        const { id } = req.params;
        const currentUser = req.headers['x-username'];

        let movies = await readMovies();
        const movie = movies.find(m => m.id === id);

        if (!movie) {
            return res.status(404).json({ error: 'Review not found' });
        }

        // Authorization: Allow if user owns it OR if user is 'admin'
        if (movie.user !== currentUser && currentUser !== 'admin') {
            return res.status(403).json({ error: 'Permission denied' });
        }

        const newMovieList = movies.filter(m => m.id !== id);
        await writeMovies(newMovieList);

        res.json({ message: 'Review deleted successfully' });

    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// ==========================================
// 6. START SERVER
// ==========================================
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});